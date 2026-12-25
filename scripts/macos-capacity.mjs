import { execFileSync } from 'node:child_process';
import { createPublicKey, randomUUID, verify } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const macJobs = new Set(['rust (macos-latest)', 'rn-ios', 'uniffi-ios']);
const notAcquired = 'The job was not acquired by Runner of type hosted even after multiple attempts';

export function capacityOnly(jobs, annotations) {
  const stalled = jobs.filter(j => j.conclusion === 'cancelled' && macJobs.has(j.name) && j.labels.includes('macos-latest') && !j.runner_name && !j.steps?.length);
  const rustStalled = stalled.some(j => j.name === 'rust (macos-latest)');
  const blockedByRust = new Set(['napi', 'ts-checks', 'ts-tests', 'ts-runtime', 'consumer-smoke', 'rn-android', 'rn-ios', 'uniffi-android', 'uniffi-ios']);
  const docsOnly = jobs.some(job => job.name === 'changes' && job.conclusion === 'success' &&
    job.steps?.some(step => step.name === 'Confirm docs-only path filter' && step.conclusion === 'success'));
  const expectedSkip = job => job.conclusion === 'skipped' && (
    (rustStalled && blockedByRust.has(job.name)) ||
    (docsOnly && /^(?:miri|sanitizer|fuzz)(?: \/ .+)?$/.test(job.name))
  );
  if (!stalled.length || jobs.some(j => j.conclusion !== 'success' && !expectedSkip(j) && !(j.name === 'gate' && j.conclusion === 'failure') && !stalled.includes(j))) return false;
  return stalled.every(j => annotations(j.id).some(a => a.message === notAcquired));
}

export function currentRun(repo, run, sha, get) {
  if (run.path !== '.github/workflows/ci.yml' || run.head_repository?.full_name !== repo || run.head_sha !== sha) return false;
  if (run.event === 'push') return run.head_branch === 'main' && get('git/ref/heads/main').object.sha === sha;
  if (run.event !== 'pull_request' || run.pull_requests?.length !== 1) return false;
  const { number, base, head } = run.pull_requests[0];
  if (!Number.isSafeInteger(number) || base.ref !== 'main' || head.sha !== sha) return false;
  const pr = get(`pulls/${number}`);
  return pr.state === 'open' && !pr.draft && pr.base.repo.full_name === repo && pr.base.ref === 'main' &&
    pr.head.repo?.full_name === repo && pr.head.ref === run.head_branch && pr.head.sha === sha &&
    [repo.split('/')[0], 'dependabot[bot]'].includes(pr.user.login) &&
    !pr.labels.some(({ name }) => /^(sdd:blocked|blocked|hold|do[ -]not[ -]merge|needs-attention|wip|no[ -]auto[ -]merge)$/i.test(name));
}

export function proofMessage(repo, runId, number, head, base, merge, review) {
  return Buffer.from(JSON.stringify(['git-tester/v1', repo, runId, number, head, base, merge, review, 'rust+uniffi-ios+rn-ios:success']));
}

export function liveMerge(repo, run, sha, merge, get) {
  if (repo !== 'loopy-lim/unikit-bridge' || run.event !== 'pull_request' || !/^[a-f0-9]{40}$/.test(merge) || !currentRun(repo, run, sha, get)) return false;
  const {number, base} = run.pull_requests[0];
  const pr = get(`pulls/${number}`);
  return /^[a-f0-9]{40}$/.test(base.sha) && pr.merge_commit_sha === merge && pr.head.sha === sha &&
    pr.base.sha === base.sha && get('git/ref/heads/main').object.sha === base.sha;
}

export function reviewPass(repo, number, sha, review, get) {
  if (!/^[1-9]\d{0,15}$/.test(review) || !/^[a-f0-9]{40}$/.test(sha)) return false;
  const comment = get(`issues/comments/${review}`);
  if (comment.issue_url !== `https://api.github.com/repos/${repo}/issues/${number}` || comment.user?.id !== 45393030 ||
      !comment.created_at || comment.created_at !== comment.updated_at || typeof comment.body !== 'string') return false;
  const lines = comment.body.trimEnd().split(/\r?\n/);
  const prefix = /^## 자동 코드 리뷰 · PASS · ([a-f0-9]{7,8})$/.exec(lines[0])?.[1];
  return !!prefix && sha.startsWith(prefix) && lines.at(-1) === `<!-- sdd:queue-review:${sha} -->` &&
    comment.body.indexOf('<!-- sdd:queue-review:') === comment.body.lastIndexOf('<!-- sdd:queue-review:');
}

export function privateResult(repo, run, sha, merge, get, publicKey) {
  if (run.run_attempt !== 2 || !liveMerge(repo, run, sha, merge, get)) return false;
  const statuses = get(`commits/${sha}/statuses?per_page=100`);
  const result = statuses.find(s => s.context === `git-tester/${run.id}/${merge}`);
  if (result?.creator?.id !== 45393030 || result.state !== 'success') return false;
  return validReceipt(repo, run, merge, result.description, publicKey, get);
}

export function validReceipt(repo, run, merge, description, publicKey, get) {
  if (!publicKey) return false;
  const {number, base} = run.pull_requests[0];
  const sha = run.head_sha;
  const match = /^v1:([1-9]\d{0,15}):([A-Za-z0-9_-]{86})$/.exec(description);
  if (!match) return false;
  const [, review, signature] = match;
  const key = createPublicKey({key: Buffer.from(publicKey, 'base64'), type: 'spki', format: 'der'});
  const message = proofMessage(repo, run.id, number, sha, base.sha, merge, review);
  if (key.asymmetricKeyType !== 'ed25519' || !verify(null, message, key, Buffer.from(signature, 'base64url'))) return false;
  return reviewPass(repo, number, sha, review, get);
}

export function route(repo, run, sha, get) {
  if (!currentRun(repo, run, sha, get)) return '';
  return capacityRoute(run, get);
}

function capacityRoute(run, get) {
  const jobs = get(`actions/runs/${run.id}/attempts/1/jobs?per_page=100`);
  const supported = jobs.jobs.some(job => job.name === 'changes' && job.steps?.some(step => step.name === 'Verify macOS capacity fallback (v3)'));
  if (!supported || jobs.total_count !== jobs.jobs.length || !capacityOnly(jobs.jobs, job => get(`check-runs/${job}/annotations?per_page=100`))) return '';
  return `rustra-mac-${run.id}-2`;
}

function main() {
  const { GITHUB_REPOSITORY: repo, RUN_ID: id, HEAD_SHA: sha, MAC_VM_ENABLED: enabled } = process.env;
  const privateMac = process.env.PRIVATE_MAC_ENABLED === 'true';
  const command = process.argv[2];
  if (enabled !== 'true' && !privateMac && command !== 'verify-auto') return;
  const api = (...args) => execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 8 << 20 });
  const get = path => JSON.parse(api(`repos/${repo}/${path}`));
  if (command === 'pending') {
    if (enabled !== 'true') return;
    const runs = get('actions/workflows/ci.yml/runs?per_page=100').workflow_runs;
    for (const run of runs.reverse()) {
      if (run.event !== 'push' || run.run_attempt !== 2 || !['queued', 'in_progress'].includes(run.status)) continue;
      const label = route(repo, run, run.head_sha, get);
      if (!label) continue;
      const { jobs } = get(`actions/runs/${run.id}/attempts/2/jobs?per_page=100`);
      for (const job of jobs) {
        if (job.status !== 'queued' || !macJobs.has(job.name)) continue;
        const match = job.labels.find(value => value.startsWith(`${label}-`) && /^[0-9a-f]{32}$/.test(value.slice(label.length + 1)));
        if (!match) continue;
        console.log(`${job.id} ${match}`);
        return;
      }
    }
    return;
  }
  if (!/^\d+$/.test(id) || !/^[0-9a-f]{40}$/.test(sha)) throw Error('Invalid run identity');
  const run = get(`actions/runs/${id}`);
  if (String(run.id) !== id) throw Error('Unexpected run ID');
  if (command === 'verify-auto') {
    if (run.workflow_id !== 276540154 || run.run_attempt !== 2 || run.triggering_actor?.id !== 45393030 ||
        !liveMerge(repo, run, sha, process.env.GITHUB_SHA, get) || !capacityRoute(run, get) ||
        !reviewPass(repo, run.pull_requests[0].number, sha, process.env.AUTO_REVIEW, get)) {
      throw Error('Invalid automatic Mac assignment');
    }
    console.log('verified');
    return;
  }
  if (run.event === 'pull_request') {
    if (command !== 'route' || run.run_attempt !== 2 || !privateMac) return;
    if (!currentRun(repo, run, sha, get)) throw Error('Stale or blocked private Mac run');
    if (!capacityRoute(run, get)) return;
    if (!privateResult(repo, run, sha, process.env.GITHUB_SHA, get, process.env.PRIVATE_MAC_PUBLIC_KEY)) throw Error('Missing or stale private Mac verification');
    console.log('ubuntu-latest');
    return;
  }
  if (enabled !== 'true') return;
  if (command === 'route' && run.run_attempt === 2) {
    const label = route(repo, run, sha, get);
    if (label) console.log(`${label}-${randomUUID().replaceAll('-', '')}`);
  }
  if (command === 'retry' && run.run_attempt === 1 && run.status === 'completed' && run.conclusion === 'failure' && route(repo, run, sha, get)) {
    api('--method', 'POST', `repos/${repo}/actions/runs/${id}/rerun`);
    console.log('Requested one isolated Mac retry after confirmed hosted capacity loss');
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
