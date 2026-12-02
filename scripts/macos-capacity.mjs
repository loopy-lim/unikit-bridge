import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const macJobs = new Set(['rust (macos-latest)', 'rn-ios', 'uniffi-ios']);
const notAcquired = 'The job was not acquired by Runner of type hosted even after multiple attempts';

export function capacityOnly(jobs, annotations) {
  const stalled = jobs.filter(j => j.conclusion === 'cancelled' && macJobs.has(j.name) && j.labels.includes('macos-latest') && !j.runner_name && !j.steps?.length);
  if (!stalled.length || jobs.some(j => !['success', 'skipped'].includes(j.conclusion) && !(j.name === 'gate' && j.conclusion === 'failure') && !stalled.includes(j))) return false;
  return stalled.every(j => annotations(j.id).some(a => a.message === notAcquired));
}

function main() {
  const {GITHUB_REPOSITORY:repo, RUN_ID:id, ATTEMPT:attempt, HEAD_SHA:sha} = process.env;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(attempt) || !/^[0-9a-f]{40}$/.test(sha)) throw Error('Invalid run identity');
  const api = (...args) => execFileSync('gh', ['api', ...args], {encoding:'utf8'});
  const get = path => JSON.parse(api(`repos/${repo}/${path}`));
  const run = get(`actions/runs/${id}`);
  if (run.path !== '.github/workflows/ci.yml' || run.event !== 'push' || run.head_branch !== 'main' || run.head_repository?.full_name !== repo || run.head_sha !== sha || get('git/ref/heads/main').object.sha !== sha) return;
  const jobs = get(`actions/runs/${id}/attempts/${attempt}/jobs?per_page=100`);
  if (jobs.total_count !== jobs.jobs.length || !capacityOnly(jobs.jobs, job => get(`check-runs/${job}/annotations?per_page=100`))) return;
  if (process.argv[2] === 'route' && attempt === '1' && run.run_attempt === 2 && process.env.MAC_VM_ENABLED === 'true') console.log(`rustra-mac-${id}-2`);
  if (process.argv[2] === 'retry' && run.run_attempt === 1 && attempt === '1' && run.conclusion === 'failure') {
    const endpoint = process.env.MAC_VM_ENABLED === 'true' ? 'rerun' : 'rerun-failed-jobs';
    api('--method', 'POST', `repos/${repo}/actions/runs/${id}/${endpoint}`);
    console.log('Retried failed jobs after confirmed hosted macOS capacity loss');
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
