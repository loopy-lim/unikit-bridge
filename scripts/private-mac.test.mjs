import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { request, buildReceipt, publish } from './private-mac.mjs';
import { privateResult } from './macos-capacity.mjs';

function fixture() {
  const repo = 'loopy-lim/unikit-bridge';
  const head = 'a'.repeat(40), base = 'b'.repeat(40), merge = 'c'.repeat(40);
  const origin = {full_name: repo};
  const {privateKey, publicKey} = generateKeyPairSync('ed25519');
  const key = publicKey.export({type: 'spki', format: 'der'}).toString('base64');
  const pr = {state: 'open', draft: false, labels: [], changed_files: 1, user: {login: 'dependabot[bot]'},
    head: {repo: origin, sha: head, ref: 'update'}, base: {repo: origin, sha: base, ref: 'main'}, merge_commit_sha: merge};
  const run = {id: 900, workflow_id: 276540154, event: 'pull_request', status: 'completed', conclusion: 'failure', run_attempt: 1,
    path: '.github/workflows/ci.yml', head_repository: origin, head_sha: head, head_branch: 'update', pull_requests: [{number: 7, head: {sha: head}, base: {ref: 'main', sha: base}}]};
  const statuses = [];
  const owner = {id: 45393030};
  const api = {
    'actions/runs/900': run, 'pulls/7': pr, 'git/ref/heads/main': {object: {sha: base}},
    'actions/runs/900/attempts/1/jobs?per_page=100': {total_count: 3, jobs: [
      {name: 'changes', conclusion: 'success', steps: [{name: 'Verify macOS capacity fallback (v3)'}]},
      {name: 'rn-ios', id: 9, conclusion: 'cancelled', labels: ['macos-latest'], steps: []}, {name: 'gate', conclusion: 'failure'}]},
    'check-runs/9/annotations?per_page=100': [{message: 'The job was not acquired by Runner of type hosted even after multiple attempts'}],
    'pulls/7/files?per_page=100': [{filename: 'package.json'}],
    'issues/comments/52': {issue_url: `https://api.github.com/repos/${repo}/issues/7`, user: owner, created_at: 'now', updated_at: 'now',
      body: `## 자동 코드 리뷰 · PASS · aaaaaaaa\n<!-- sdd:queue-review:${head} -->`},
    [`commits/${merge}`]: {parents: [{sha: base}, {sha: head}]}, [`commits/${head}/statuses?per_page=100`]: statuses,
    'actions/variables/RUSTRA_PRIVATE_MAC_ENABLED': {value: 'true'}, 'actions/variables/RUSTRA_PRIVATE_MAC_PUBLIC_KEY': {value: key},
  };
  const get = path => { assert.ok(Object.hasOwn(api, path), path); return structuredClone(api[path]); };
  const posts = [];
  const post = (path, body) => {
    posts.push(path);
    if (path === `statuses/${head}`) statuses.unshift({...body, creator: owner});
    if (path === 'actions/runs/900/rerun') run.run_attempt++;
  };
  const job = request('900', '52', get);
  const build = callback => buildReceipt(job, privateKey, get, callback);
  return {job, api, pr, build, get, post, posts, verify: () => privateResult(repo, run, head, merge, get, key)};
}

test('a verified build authorizes only the matching retry and cannot issue another', () => {
  const {job, build, get, post, posts, verify} = fixture();
  const receipt = build(candidate => assert.deepEqual(candidate, job));
  assert.equal(verify(), false);
  publish(job, receipt, get, post);
  assert.equal(verify(), true);
  assert.throws(() => publish(job, receipt, get, post));
  assert.deepEqual(posts, [`statuses/${job.head}`, 'actions/runs/900/rerun']);
});

test('failed build, stale head, protected rename, incomplete files or edited review cannot be signed', () => {
  assert.throws(() => fixture().build(() => { throw Error('build failed'); }), /build failed/);
  for (const mutate of [
    ({pr}) => { pr.head.sha = 'd'.repeat(40); },
    ({pr}) => { pr.changed_files = 101; },
    ({api}) => { api['pulls/7/files?per_page=100'][0].previous_filename = '.github/workflows/ci.yml'; },
    ({api}) => { api['issues/comments/52'].updated_at = 'later'; },
    ({api}) => { api['git/ref/heads/main'].object.sha = 'd'.repeat(40); },
  ]) {
    const state = fixture();
    assert.throws(() => state.build(() => mutate(state)));
    assert.deepEqual(state.posts, []);
  }
});

test('wrong controller key and disabled switch fail before publication; stale state after posting prevents retry', () => {
  const {job, build, get, post, posts, pr, api} = fixture();
  const receipt = build(() => {});
  assert.throws(() => publish(job, fixture().build(() => {}), get, post), /Invalid private/);
  api['actions/variables/RUSTRA_PRIVATE_MAC_ENABLED'].value = 'false';
  assert.throws(() => publish(job, receipt, get, post), /disabled/);
  assert.deepEqual(posts, []);
  api['actions/variables/RUSTRA_PRIVATE_MAC_ENABLED'].value = 'true';
  assert.throws(() => publish(job, receipt, get, (path, body) => { post(path, body); pr.draft = true; }));
  assert.deepEqual(posts, [`statuses/${job.head}`]);
});
