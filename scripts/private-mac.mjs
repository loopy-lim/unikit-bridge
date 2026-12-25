import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { liveMerge, proofMessage, reviewPass, route, validReceipt } from './macos-capacity.mjs';

const repo = 'loopy-lim/unikit-bridge';
const control = join(homedir(), '.git-tester-control');
const keyFile = join(control, 'signing.pem');
const api = (...args) => execFileSync('gh', ['api', ...args], {encoding: 'utf8', timeout: 30000, maxBuffer: 8 << 20});
const read = path => JSON.parse(api(`repos/${repo}/${path}`));
const publicKey = key => createPublicKey(key).export({type: 'spki', format: 'der'}).toString('base64');

export function request(id, review, get) {
  if (!/^[1-9]\d{0,15}$/.test(id) || !/^[1-9]\d{0,15}$/.test(review)) throw Error('Expected run ID and review comment ID');
  const run = get(`actions/runs/${id}`);
  const head = run.head_sha;
  if (String(run.id) !== id || run.workflow_id !== 276540154 || run.event !== 'pull_request' || run.run_attempt !== 1 ||
      run.status !== 'completed' || run.conclusion !== 'failure' || !/^[a-f0-9]{40}$/.test(head) || !route(repo, run, head, get)) {
    throw Error('Not a supported first-attempt PR capacity failure');
  }
  const {number, base} = run.pull_requests[0];
  const pr = get(`pulls/${number}`);
  const merge = pr.merge_commit_sha;
  if (!liveMerge(repo, run, head, merge, get) || !reviewPass(repo, number, head, review, get)) throw Error('Stale merge or missing review');
  const parents = get(`commits/${merge}`).parents;
  if (parents.length !== 2 || parents[0].sha !== base.sha || parents[1].sha !== head) throw Error('Unexpected merge parents');
  const files = get(`pulls/${number}/files?per_page=100`);
  if (!files.length || files.length !== pr.changed_files || files.some(f => [f.filename, f.previous_filename].some(p => p && /^(?:\.github\/|scripts\/|\.gitmodules$|examples\/uniffi-ios-smoke\/build-and-run\.sh$)/i.test(p)))) throw Error('Protected or incomplete file list');
  return {run, number, head, base: base.sha, merge, review};
}

function sameRequest(job, get) {
  const next = request(String(job.run.id), job.review, get);
  if (['number', 'head', 'base', 'merge'].some(k => next[k] !== job[k])) throw Error('PR changed during validation');
}

export function buildReceipt(job, key, get, build) {
  build(job);
  sameRequest(job, get);
  const message = proofMessage(repo, job.run.id, job.number, job.head, job.base, job.merge, job.review);
  return `v1:${job.review}:${sign(null, message, key).toString('base64url')}`;
}

function enabled(get) {
  if (get('actions/variables/RUSTRA_PRIVATE_MAC_ENABLED').value !== 'true') throw Error('Private Mac recovery is disabled');
  return get('actions/variables/RUSTRA_PRIVATE_MAC_PUBLIC_KEY').value;
}

export function publish(job, description, get, post) {
  const key = enabled(get);
  if (!description.startsWith(`v1:${job.review}:`) || !validReceipt(repo, job.run, job.merge, description, key, get)) throw Error('Invalid private Mac receipt');
  const context = `git-tester/${job.run.id}/${job.merge}`;
  sameRequest(job, get);
  const latest = () => get(`commits/${job.head}/statuses?per_page=100`).find(s => s.context === context);
  const matches = status => status?.creator?.id === 45393030 && status.state === 'success' && status.description === description;
  if (!matches(latest())) post(`statuses/${job.head}`, {context, description, state: 'success'});
  if (!matches(latest()) || enabled(get) !== key) throw Error('Published receipt not confirmed');
  sameRequest(job, get);
  post(`actions/runs/${job.run.id}/rerun`, {});
}

function macBuild(job) {
  const worker = '/Library/GitTester/bin/git-tester-mac.sh';
  const info = lstatSync(worker);
  if (!info.isFile() || info.uid !== 0 || (info.mode & 0o022) || !readFileSync(worker).equals(readFileSync(new URL('git-tester-mac.sh', import.meta.url)))) {
    throw Error('Installed Mac worker does not match the trusted controller');
  }
  execFileSync('/usr/bin/sudo', ['-n', '-u', 'git-tester', '--', worker], {
    cwd: '/', input: `${job.number} ${job.head} ${job.base} ${job.merge}\n`,
    stdio: ['pipe', 'inherit', 'inherit'], timeout: 9000000,
  });
}

function main() {
  const [mode, id, review, description] = process.argv.slice(2);
  if (!['init', 'check', 'build', 'publish'].includes(mode)) throw Error('Expected init, check, build or publish');
  if (mode === 'check') {
    const {number, head, base, merge} = request(id, review, read);
    return console.log(JSON.stringify({number, head, base, merge}));
  }
  if (mode === 'publish') {
    if (JSON.parse(api('user')).id !== 45393030) throw Error('Unexpected publisher');
    return publish(request(id, review, read), description, read, (path, data) => {
      api('--method', 'POST', `repos/${repo}/${path}`, ...Object.entries(data).flatMap(([k, v]) => ['-f', `${k}=${v}`]));
    });
  }
  if (process.platform !== 'darwin' || process.arch !== 'arm64' || [0, 502].includes(process.getuid())) throw Error('Use the private Mac controller account');
  if (mode === 'init') mkdirSync(control, {mode: 0o700, recursive: true});
  const dir = lstatSync(control);
  if (!dir.isDirectory() || dir.uid !== process.getuid() || (dir.mode & 0o077)) throw Error('Insecure controller directory');
  if (mode === 'init') {
    const {privateKey} = generateKeyPairSync('ed25519');
    writeFileSync(keyFile, privateKey.export({format: 'pem', type: 'pkcs8'}), {flag: 'wx', mode: 0o600});
    return console.log(publicKey(privateKey));
  }
  const info = lstatSync(keyFile);
  if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o077)) throw Error('Insecure signing key');
  const key = createPrivateKey(readFileSync(keyFile));
  const lock = join(control, 'busy');
  mkdirSync(lock);
  try {
    const job = request(id, review, read);
    const receipt = buildReceipt(job, key, read, macBuild);
    writeFileSync(join(control, `${id}-${job.merge}.receipt`), receipt, {flag: 'wx', mode: 0o600});
    console.log(receipt);
  } finally {
    rmdirSync(lock);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
