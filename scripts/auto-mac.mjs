import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { reviewPass, route } from './macos-capacity.mjs';
import { request } from './private-mac.mjs';

const repo = 'loopy-lim/unikit-bridge';
const assignment = 'RUSTRA_AUTO_MAC_ASSIGNMENT';
const marker = 'Validate automatic Mac assignment (v1)';
const workflow = '.github/workflows/ci.yml';
const assignmentPath = `actions/variables/${assignment}`;

function active(vars) {
  const flag = name => vars.find(v => v.name === name)?.value === 'true';
  return flag('RUSTRA_AUTO_MAC_ENABLED') && !flag('RUSTRA_PRIVATE_MAC_ENABLED') && !flag('RUSTRA_MAC_VM_ENABLED');
}

function approved(number, sha, get, hasPass) {
  if (!hasPass(`https://github.com/${repo}/pull/${number}`, sha)) return;
  const comments = get(`issues/${number}/comments?per_page=100`);
  if (comments.length >= 100) return;
  const reviews = comments.filter(c => c.user?.id === 45393030 && c.body?.includes(`<!-- sdd:queue-review:${sha} -->`));
  if (reviews.length !== 1) return;
  const id = String(reviews[0].id);
  if (reviewPass(repo, number, sha, id, get)) return id;
}

export function candidate(run, trusted, get, hasPass) {
  const head = run.head_sha;
  if (run.workflow_id !== 276540154 || run.run_attempt !== 1 || run.status !== 'completed' || run.conclusion !== 'failure' ||
      !Number.isSafeInteger(run.id) || !/^[a-f0-9]{40}$/.test(head) || !route(repo, run, head, get)) return;
  const first = get(`actions/runs/${run.id}/attempts/1/jobs?per_page=100`).jobs;
  if (!first.some(j => j.name === 'changes' && j.conclusion === 'success' && j.steps?.some(s => s.name === marker && s.conclusion === 'success'))) return;
  const gates = first.filter(j => j.name === 'gate');
  const steps = gates[0]?.steps;
  if (gates.length !== 1 || gates[0].conclusion !== 'failure' || !steps?.some(s => s.name === 'Lint workflow definitions (actionlint)' && s.conclusion === 'success') ||
      !steps.some(s => s.name === 'Aggregate mandatory results' && s.conclusion === 'failure') ||
      steps.some(s => s.name !== 'Aggregate mandatory results' && s.conclusion !== 'success')) return;
  const matches = sha => get(`contents/${workflow}?ref=${sha}`).sha === trusted;
  if (!matches(head)) return;
  if (run.event === 'push') {
    if (run.actor?.id !== 45393030) return;
    const pulls = get(`commits/${head}/pulls?per_page=100`);
    if (pulls.length !== 1) return;
    const [merged] = pulls;
    if (!merged.merged_at || merged.merge_commit_sha !== head || merged.base.ref !== 'main' || merged.base.repo.full_name !== repo ||
        merged.head.repo?.full_name !== repo || !['loopy-lim', 'dependabot[bot]'].includes(merged.user.login) ||
        !approved(merged.number, merged.head.sha, get, hasPass)) return;
    return {number: 0, head, base: head, merge: head, review: '0'};
  }
  const {number, base} = run.pull_requests[0];
  if (!matches(base.sha)) return;
  const review = approved(number, head, get, hasPass);
  if (!review) return;
  const job = request(String(run.id), review, get);
  if (job.head !== head || job.number !== number || job.base !== base.sha || !matches(job.merge)) return;
  return job;
}

function binding(run, job, label) {
  return [run.id, job.number, job.base, job.head, job.merge, label, job.review].join(':');
}

export function tick({trusted, read, write, hasPass, now = Date.now()}) {
  const variables = () => {
    const list = read('actions/variables?per_page=100');
    if (list.total_count !== list.variables.length) throw Error('Incomplete variable list');
    return list.variables;
  };
  const vars = variables();
  if (!active(vars)) return 'disabled';
  const pending = vars.find(v => v.name === assignment);
  if (pending) {
    const [id] = pending.value.split(':');
    if (!/^[1-9]\d{0,15}$/.test(id)) throw Error('Malformed active assignment');
    const run = read(`actions/runs/${id}`);
    if (run.workflow_id !== 276540154 || String(run.id) !== id) throw Error('Unexpected assigned workflow');
    if (run.run_attempt === 1 || run.status !== 'completed') {
      if (now - Date.parse(pending.created_at) > (run.run_attempt === 1 ? 10 : 180) * 60000) throw Error(`Assignment ${id} requires operator attention`);
      return `pending ${id}`;
    }
    if (read(assignmentPath).value !== pending.value) throw Error('Assignment changed');
    write('DELETE', assignmentPath);
    return `finished ${id} ${run.conclusion}`;
  }
  const runs = read('actions/workflows/ci.yml/runs?status=failure&per_page=30').workflow_runs;
  for (const run of runs) {
    if (run.run_attempt !== 1 || !['push', 'pull_request'].includes(run.event) || !(Date.parse(run.updated_at) > now - 86400000)) continue;
    const cache = new Map();
    const get = path => {
      if (!cache.has(path)) cache.set(path, read(path));
      return cache.get(path);
    };
    let job;
    try {
      job = candidate(run, trusted, get, hasPass);
    } catch (error) {
      if (/^(Protected or incomplete file list|Stale merge or missing review|Unexpected merge parents)$/.test(error.message)) continue;
      throw error;
    }
    if (!job) continue;
    const label = `git-tester-${job.number}-${randomUUID().replaceAll('-', '')}`;
    const value = binding(run, job, label);
    if (!active(variables())) return 'disabled';
    write('POST', 'actions/variables', {name: assignment, value});
    try {
      cache.clear();
      const live = get(`actions/runs/${run.id}`);
      const confirmed = candidate(live, trusted, get, hasPass);
      if (!confirmed || binding(live, confirmed, label) !== value || !active(variables()) || read(assignmentPath).value !== value) {
        throw Error('Assignment changed before retry');
      }
    } catch (error) {
      if (read(assignmentPath).value === value) write('DELETE', assignmentPath);
      throw error;
    }
    write('POST', `actions/runs/${run.id}/rerun`);
    return `requested ${run.id}`;
  }
  return 'idle';
}

async function main() {
  const trusted = process.env.TRUSTED_CI_BLOB;
  if (!/^[a-f0-9]{40}$/.test(trusted)) throw Error('Missing trusted CI workflow digest');
  const api = args => execFileSync('gh', ['api', ...args], {encoding: 'utf8', maxBuffer: 8 << 20, timeout: 30000});
  if (JSON.parse(api(['user'])).id !== 45393030) throw Error('Unexpected GitHub operator');
  const {Database} = await import('bun:sqlite');
  const db = new Database(join(homedir(), '.local/state/sdd-reviews/loopy-lim.sqlite'), {readonly: true});
  const pass = db.query("SELECT 1 FROM reviews WHERE url=? AND sha=? AND verdict='PASS'");
  const result = tick({trusted, hasPass: (url, sha) => !!pass.get(url, sha),
    read: path => JSON.parse(api([`repos/${repo}/${path}`])),
    write: (method, path, body = {}) => api(['--method', method, `repos/${repo}/${path}`, ...Object.entries(body).flatMap(([k, v]) => ['-f', `${k}=${v}`])]),
  });
  console.log(result);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
