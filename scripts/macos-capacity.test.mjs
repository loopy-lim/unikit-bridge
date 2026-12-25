import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { capacityOnly, currentRun, privateResult, proofMessage, route } from './macos-capacity.mjs';

const mac = {id:1, name:'rust (macos-latest)', conclusion:'cancelled', runner_name:'', steps:[], labels:['macos-latest']};
const gate = {name:'gate', conclusion:'failure'};
const evidence = () => [{message:'The job was not acquired by Runner of type hosted even after multiple attempts'}];
test('only unassigned hosted macOS capacity loss may retry', () => {
  assert.equal(capacityOnly([mac,gate,{name:'rn-ios',conclusion:'skipped'}], evidence), true);
  for (const changed of [{runner_name:'host'}, {steps:[{}]}, {labels:['self-hosted']}, {conclusion:'failure'}, {name:'unrelated'}]) assert.equal(capacityOnly([{...mac,...changed},gate],evidence),false);
  assert.equal(capacityOnly([mac,gate],()=>[]),false);
  assert.equal(capacityOnly([mac,gate,{name:'ts-tests',conclusion:'failure'}],evidence),false);
  assert.equal(capacityOnly([gate],evidence),false);
  assert.equal(capacityOnly([{...mac, name: 'rn-ios'},gate,{name:'ts-tests',conclusion:'skipped'}],evidence),false);
});

const repo = 'owner/repo';
const sha = 'a'.repeat(40);
const source = {full_name: repo};

test('pending finds a queued Mac job in a workflow response larger than 1 MiB', t => {
  const dir = mkdtempSync(join(tmpdir(), 'mac-capacity-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const label = `rustra-mac-123-2-${'a'.repeat(32)}`;
  const push = {id:123, event:'push', status:'queued', run_attempt:2, head_branch:'main', head_sha:sha,
    head_repository:source, path:'.github/workflows/ci.yml', payload:'x'.repeat(1024 * 1024)};
  const changes = {name:'changes', conclusion:'success', steps:[{name:'Verify macOS capacity fallback (v3)'}]};
  const responses = {
    'actions/workflows/ci.yml/runs?per_page=100': {workflow_runs:[push]},
    'git/ref/heads/main': {object:{sha}},
    'actions/runs/123/attempts/1/jobs?per_page=100': {total_count:3, jobs:[mac, gate, changes]},
    'check-runs/1/annotations?per_page=100': evidence(),
    'actions/runs/123/attempts/2/jobs?per_page=100': {jobs:[{id:42, name:'rn-ios', status:'queued', labels:[label]}]},
  };
  writeFileSync(join(dir, 'responses.json'), JSON.stringify(responses));
  writeFileSync(join(dir, 'gh'), `#!/usr/bin/env node
const data = require('./responses.json');
console.log(JSON.stringify(data[process.argv[3].slice('repos/${repo}/'.length)]));
`, {mode:0o700});
  const script = fileURLToPath(new URL('./macos-capacity.mjs', import.meta.url));
  const output = execFileSync(process.execPath, [script, 'pending'], {
    encoding:'utf8', env:{...process.env, PATH:`${dir}:${process.env.PATH}`, MAC_VM_ENABLED:'true', GITHUB_REPOSITORY:repo},
  });
  assert.equal(output.trim(), `42 ${label}`);
});
const run = {
  id: 123, path: '.github/workflows/ci.yml', event: 'pull_request', head_branch: 'feature',
  head_sha: sha, head_repository: source,
  pull_requests: [{number: 7, base: {ref: 'main'}, head: {sha}}],
};
const pr = {
  state: 'open', draft: false, labels: [], user: {login: 'dependabot[bot]'},
  head: {repo: source, sha, ref: 'feature'}, base: {repo: source, ref: 'main'},
};

test('an isolated rerun requires a matching live PR and the complete first attempt', () => {
  const get = path => {
    if (path === 'pulls/7') return pr;
    if (path === 'actions/runs/123/attempts/1/jobs?per_page=100') return {total_count: 3, jobs: [mac, gate,
      {name: 'changes', conclusion: 'success', steps: [{name: 'Verify macOS capacity fallback (v3)'}]},
    ]};
    if (path === 'check-runs/1/annotations?per_page=100') return evidence();
    throw Error(path);
  };
  assert.equal(route(repo, run, sha, get), 'rustra-mac-123-2');
  assert.equal(route(repo, run, sha, path => path.includes('/jobs?') ? {total_count: 2, jobs: [mac,gate]} : get(path)), '');
  assert.equal(route(repo, run, sha, path => path.includes('/jobs?') ? {...get(path), total_count: 4} : get(path)), '');
  assert.equal(route(repo, run, sha, path => path.includes('annotations') ? [] : get(path)), '');
});

test('private proof binds the latest owner result to the exact head, base, merge and run', () => {
  const name = 'loopy-lim/unikit-bridge';
  const origin = {full_name: name};
  const merge = 'b'.repeat(40);
  const base = {ref: 'main', sha: 'c'.repeat(40), repo: origin};
  const live = {...pr, merge_commit_sha: merge, base, head: {...pr.head, repo: origin}};
  const attempt = {...run, run_attempt: 2, head_repository: origin, pull_requests: [{number: 7, base, head: {sha}}]};
  const {privateKey, publicKey} = generateKeyPairSync('ed25519');
  const key = publicKey.export({type: 'spki', format: 'der'}).toString('base64');
  const signature = sign(null, proofMessage(name, 123, 7, sha, base.sha, merge, '789'), privateKey).toString('base64url');
  const proof = {context: `git-tester/123/${merge}`, state: 'success', creator: {id: 45393030}, description: `v1:789:${signature}`};
  const comment = {user: {id: 45393030}, issue_url: `https://api.github.com/repos/${name}/issues/7`, created_at: 't', updated_at: 't', body: `## 자동 코드 리뷰 · PASS · aaaaaaaa\n<!-- sdd:queue-review:${sha} -->`};
  const check = (statuses, change = {}, main = base.sha, target = attempt, receipt = comment) => privateResult(name, target, sha, merge, path => {
    if (path === 'issues/comments/789') return receipt;
    if (path === 'pulls/7') return {...live, ...change};
    if (path === 'git/ref/heads/main') return {object: {sha: main}};
    if (path === `commits/${sha}/statuses?per_page=100`) return statuses;
    throw Error(path);
  }, key);
  assert.equal(check([proof]), true);
  assert.equal(check([proof], {}, base.sha, attempt, {...comment, updated_at: 'later'}), false);
  assert.equal(check([{...proof, description: `v1:788:${signature}`}]), false);
  assert.equal(check([{...proof, description: 'Rust, UniFFI iOS and RN iOS passed'}]), false);
  assert.equal(check([]), false);
  for (const change of [{creator: {id: 1}}, {state: 'failure'}, {description: 'partial'}]) {
    assert.equal(check([{...proof, ...change}, proof]), false);
  }
  assert.equal(check([{...proof, context: `git-tester/124/${merge}`}]), false);
  assert.equal(check([proof], {merge_commit_sha: sha}), false);
  assert.equal(check([proof], {}, sha), false);
  assert.equal(check([proof], {}, base.sha, {...attempt, run_attempt: 3}), false);
});

test('never route forks, stale or held PRs, untrusted authors or unrelated runs', () => {
  for (const changed of [
    {draft: true}, {state: 'closed'}, {labels: [{name: 'sdd:blocked'}]}, {user: {login: 'other'}},
    {head: {...pr.head, sha: 'old'}}, {head: {...pr.head, repo: {full_name: 'other/repo'}}},
    {base: {...pr.base, ref: 'release'}},
  ]) assert.equal(currentRun(repo, run, sha, () => ({...pr, ...changed})), false);
  for (const changed of [
    {event: 'pull_request_target'}, {head_sha: 'stale'}, {head_repository: null},
    {pull_requests: []}, {path: '.github/workflows/release.yml'},
  ]) assert.equal(currentRun(repo, {...run, ...changed}, sha, () => pr), false);
  const push = {...run, event: 'push', head_branch: 'main'};
  assert.equal(currentRun(repo, push, sha, () => ({object: {sha}})), true);
  assert.equal(currentRun(repo, push, sha, () => ({object: {sha: 'newer'}})), false);
});
