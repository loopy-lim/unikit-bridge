import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {tick} from './auto-mac.mjs';

const trusted = 'e'.repeat(40);
const head = 'a'.repeat(40), base = 'b'.repeat(40), merge = 'c'.repeat(40);
const repo = 'loopy-lim/unikit-bridge';
const assignment = 'RUSTRA_AUTO_MAC_ASSIGNMENT';
const marker = 'Validate automatic Mac assignment (v1)';

function fixture(push = false) {
  const origin = {full_name: repo};
  const pr = {state: 'open', draft: false, labels: [], changed_files: 1, user: {login: 'dependabot[bot]'},
    head: {repo: origin, sha: head, ref: 'update'}, base: {repo: origin, sha: base, ref: 'main'}, merge_commit_sha: merge};
  const run = {id: 925, workflow_id: 276540154, event: push ? 'push' : 'pull_request', updated_at: new Date().toISOString(), actor: {id: 45393030},
    status: 'completed', conclusion: 'failure', run_attempt: 1, path: '.github/workflows/ci.yml', head_repository: origin, head_sha: head,
    head_branch: push ? 'main' : 'update', pull_requests: push ? [] : [{number: 7, head: {sha: head}, base: {ref: 'main', sha: base}}]};
  const vars = [{name: 'RUSTRA_AUTO_MAC_ENABLED', value: 'true'}];
  const comment = {id: 52, issue_url: `https://api.github.com/repos/${repo}/issues/7`, user: {id: 45393030}, created_at: 'now', updated_at: 'now',
    body: `## 자동 코드 리뷰 · PASS · aaaaaaaa\n<!-- sdd:queue-review:${head} -->`};
  const jobs = [{name: 'changes', conclusion: 'success', steps: [{name: marker, conclusion: 'success'}, {name: 'Verify macOS capacity fallback (v3)'}]},
    {name: 'rn-ios', id: 9, conclusion: 'cancelled', labels: ['macos-latest'], steps: []},
    {name: 'gate', conclusion: 'failure', steps: [{name: 'Lint workflow definitions (actionlint)', conclusion: 'success'}, {name: 'Aggregate mandatory results', conclusion: 'failure'}]}];
  const api = {
    'actions/workflows/ci.yml/runs?status=failure&per_page=30': {workflow_runs: [run]},
    'actions/runs/925': run, 'pulls/7': pr, 'git/ref/heads/main': {object: {sha: push ? head : base}},
    [`commits/${head}/pulls?per_page=100`]: [{...pr, number: 7, merged_at: 'now', merge_commit_sha: head}],
    'actions/runs/925/attempts/1/jobs?per_page=100': {total_count: jobs.length, jobs},
    'check-runs/9/annotations?per_page=100': [{message: 'The job was not acquired by Runner of type hosted even after multiple attempts'}],
    'pulls/7/files?per_page=100': [{filename: 'package.json'}], 'issues/comments/52': comment, 'issues/7/comments?per_page=100': [comment],
    [`commits/${merge}`]: {parents: [{sha: base}, {sha: head}]},
  };
  for (const sha of [head, base, merge]) api[`contents/.github/workflows/ci.yml?ref=${sha}`] = {sha: trusted};
  const writes = [];
  const config = {trusted, hasPass: (url, sha) => url.endsWith('/pull/7') && sha === head,
    read(path) {
      if (path === 'actions/variables?per_page=100') return structuredClone({total_count: vars.length, variables: vars});
      if (path === `actions/variables/${assignment}`) return structuredClone(vars[1]);
      assert.ok(Object.hasOwn(api, path), path);
      return structuredClone(api[path]);
    },
    write(method, path, data) {
      writes.push(`${method} ${path}`);
      if (method === 'DELETE') vars.pop();
      else if (path === 'actions/variables') vars.push({...data, created_at: new Date().toISOString()});
      else { run.run_attempt++; run.status = 'queued'; }
    },
  };
  return {run, api, jobs, pr, vars, writes, comment, config, scan: () => tick(config)};
}

test('one bounded retry and no duplicate dispatch for an eligible PR or current main', () => {
  for (const push of [true, false]) {
    const f = fixture(push);
    assert.equal(f.scan(), 'requested 925');
    const prefix = push ? `925:0:${head}:${head}:${head}:git-tester-0-` : `925:7:${base}:${head}:${merge}:git-tester-7-`;
    assert.match(f.vars[1].value, new RegExp(`^${prefix}[a-f0-9]{32}:${push ? 0 : 52}$`));
    assert.equal(f.scan(), 'pending 925');
    f.run.status = 'completed';
    f.run.conclusion = 'success';
    assert.equal(f.scan(), 'finished 925 success');
    assert.equal(f.scan(), 'idle');
    assert.deepEqual(f.writes, ['POST actions/variables', 'POST actions/runs/925/rerun', `DELETE actions/variables/${assignment}`]);
  }
});

test('a seven-digit PASS covers iOS and docs-only Rust capacity failures exactly once', () => {
  for (const docs of [false, true]) {
    const f = fixture();
    f.comment.body = f.comment.body.replace('aaaaaaaa\n', 'aaaaaaa\n');
    if (docs) {
      f.jobs[0].steps.push({name: 'Confirm docs-only path filter', conclusion: 'success'});
      f.jobs[1].name = 'rust (macos-latest)';
      f.jobs.push(...['rn-ios', 'miri', 'sanitizer', 'fuzz', 'napi'].map(name => ({name, conclusion: 'skipped'})));
      f.api['actions/runs/925/attempts/1/jobs?per_page=100'].total_count = f.jobs.length;
    } else f.jobs[1].name = 'uniffi-ios';
    assert.equal(f.scan(), 'requested 925');
    assert.equal(f.scan(), 'pending 925');
    assert.equal(f.writes.filter(path => path.endsWith('/rerun')).length, 1);
  }
});

test('the trusted verifier rechecks the review, actor and live merge after dispatch', t => {
  const dir = mkdtempSync(join(tmpdir(), 'verify-auto-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  writeFileSync(join(dir, 'gh'), `#!/usr/bin/env node
const data = require('./responses.json');
console.log(JSON.stringify(data[process.argv[3].slice('repos/${repo}/'.length)]));
`, {mode: 0o700});
  const verify = change => {
    const f = fixture();
    f.run.run_attempt = 2;
    f.run.status = 'in_progress';
    f.run.triggering_actor = {id: 45393030};
    change(f);
    writeFileSync(join(dir, 'responses.json'), JSON.stringify(f.api));
    return spawnSync(process.execPath, [fileURLToPath(new URL('./macos-capacity.mjs', import.meta.url)), 'verify-auto'], {
      encoding: 'utf8', env: {PATH: `${dir}:${process.env.PATH}`, GITHUB_REPOSITORY: repo, HEAD_SHA: head, GITHUB_SHA: merge, RUN_ID: '925', AUTO_REVIEW: '52'},
    });
  };
  const valid = verify(() => {});
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(valid.stdout.trim(), 'verified');
  for (const change of [
    f => { f.pr.labels.push({name: 'hold'}); }, f => { f.pr.merge_commit_sha = head; },
    f => { f.run.triggering_actor.id = 1; }, f => { f.run.run_attempt = 3; },
    f => { f.comment.updated_at = 'edited'; }, f => { f.jobs[1].runner_name = 'hosted'; },
  ]) assert.match(verify(change).stderr, /Invalid automatic Mac assignment/);
});

test('reject stale, unreviewed, forked, unsupported and non-capacity runs before any write', () => {
  for (const change of [
    f => { f.pr.draft = true; }, f => { f.pr.head.repo = {full_name: 'fork/clone'}; }, f => { f.config.hasPass = () => false; },
    f => { f.comment.updated_at = 'edited'; }, f => { f.jobs[0].steps.shift(); }, f => { f.jobs[1].runner_name = 'hosted'; },
    f => { f.jobs[2].steps[0].conclusion = 'failure'; f.jobs[2].steps[1].conclusion = 'skipped'; },
    f => { f.jobs[2].steps.pop(); }, f => { f.jobs[2].steps.push({name: 'post', conclusion: 'failure'}); },
    f => { f.api['check-runs/9/annotations?per_page=100'] = []; }, f => { f.pr.base.sha = 'f'.repeat(40); },
    f => { f.api['pulls/7/files?per_page=100'][0].previous_filename = '.github/workflows/ci.yml'; },
    f => { f.api[`contents/.github/workflows/ci.yml?ref=${merge}`].sha = '0'.repeat(40); },
    f => { f.run.run_attempt = 2; }, f => { f.vars[0].value = 'false'; }, f => { f.vars.push({name: 'RUSTRA_MAC_VM_ENABLED', value: 'true'}); },
  ]) {
    const f = fixture();
    change(f);
    assert.ok(['idle', 'disabled'].includes(f.scan()));
    assert.deepEqual(f.writes, []);
  }
});

test('main must be the exact merge of a reviewed same-repository PR', () => {
  for (const change of [
    f => { f.api[`commits/${head}/pulls?per_page=100`] = []; },
    f => { f.api[`commits/${head}/pulls?per_page=100`][0].merge_commit_sha = base; },
    f => { f.config.hasPass = () => false; }, f => { f.comment.updated_at = 'edited'; },
    f => { f.pr.head.repo = {full_name: 'fork/other'}; }, f => { f.run.actor.id = 1; },
  ]) {
    const f = fixture(true);
    change(f);
    assert.equal(f.scan(), 'idle');
    assert.deepEqual(f.writes, []);
  }
});

test('review revoked during reservation releases only our assignment', () => {
  for (const replaced of [false, true]) {
    const f = fixture();
    const write = f.config.write;
    f.config.write = (...args) => {
      write(...args);
      f.comment.updated_at = 'edited';
      if (replaced) f.vars[1].value = 'different';
    };
    assert.throws(f.scan, /changed before retry/);
    assert.equal(f.vars.length, replaced ? 2 : 1);
    assert.ok(!f.writes.some(path => path.endsWith('/rerun')));
  }
});

test('a moved head releases the reservation without rerun; uncertain rerun never posts twice', () => {
  const f = fixture();
  const save = f.config.write;
  f.config.write = (...args) => { save(...args); f.pr.head.sha = base; };
  assert.throws(f.scan, /changed before retry/);
  assert.deepEqual(f.writes, ['POST actions/variables', `DELETE actions/variables/${assignment}`]);
  const g = fixture();
  const write = g.config.write;
  g.config.write = (...args) => { if (args[1].endsWith('/rerun')) throw Error('timeout'); write(...args); };
  assert.throws(g.scan, /timeout/);
  assert.equal(g.scan(), 'pending 925');
  assert.equal(g.writes.length, 1);
});

test('actual workflow shell binds label selection to exact event, attempt, run, PR and commit', t => {
  const yaml = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const script = yaml.split(`- name: ${marker}`)[1].split('run: |\n')[1].split('\n      - name:')[0];
  const dir = mkdtempSync(join(tmpdir(), 'mac-select-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  for (const push of [true, false]) {
    const f = fixture(push);
    f.scan();
    const env = {GITHUB_RUN_ATTEMPT: '2', GITHUB_TRIGGERING_ACTOR: 'loopy-lim', GITHUB_REPOSITORY: repo, SOURCE: repo, GITHUB_RUN_ID: '925', ENABLED: 'true',
      PR: push ? '0' : '7', BASE: push ? head : base, HEAD: head, GITHUB_SHA: push ? head : merge, ASSIGNMENT: f.vars[1].value,
      GITHUB_REF: push ? 'refs/heads/main' : 'refs/pull/7/merge', GITHUB_EVENT_NAME: f.run.event};
    for (const changes of [{}, {GITHUB_TRIGGERING_ACTOR: 'other'}, {GITHUB_RUN_ATTEMPT: '1'}, {GITHUB_RUN_ID: '924'}, {GITHUB_SHA: base}, {SOURCE: 'other'}, {ENABLED: 'false'}, {ASSIGNMENT: `${env.ASSIGNMENT}\ninvalid`}]) {
      const output = join(dir, `${push}-${Object.keys(changes).join('-')}`);
      const result = spawnSync('bash', ['-ec', script], {env: {...env, ...changes, GITHUB_OUTPUT: output}});
      if (!Object.keys(changes).length) {
        assert.equal(result.status, 0);
        assert.equal(readFileSync(output, 'utf8').trim(), `${push ? '' : 'review=52\n'}label=${env.ASSIGNMENT.split(':')[5]}`);
      } else assert.equal(existsSync(output), false);
    }
  }
});
