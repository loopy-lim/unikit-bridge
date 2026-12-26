import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { noticePath, revisionOf } from '../dev-session.js';
import {
  UnikitCommandError,
  createNodeBootstrap,
  nodeRuntimeCandidates,
  resolveNodeRuntime,
} from './index.js';

const processTest = process.versions.bun || process.platform === 'win32' ? test.skip : test;
const previousBinary = process.env.UNIKIT_NODE_BINARY;
test.beforeEach(() => {
  delete process.env.UNIKIT_NODE_BINARY;
});
test.afterEach(() => {
  if (previousBinary === undefined) delete process.env.UNIKIT_NODE_BINARY;
  else process.env.UNIKIT_NODE_BINARY = previousBinary;
});

function executable(path: string) {
  writeFileSync(
    path,
    `#!${process.execPath}\nprocess.stdin.resume();process.stdin.on('end',()=>console.log(JSON.stringify({ok:true,result:{value:42,cwd:process.cwd()}})));\n`,
  );
  chmodSync(path, 0o755);
}

void processTest(
  'one-shot clients block changed binaries and join a later compatible dev session',
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'unikit-late-dev-'));
    mkdirSync(join(root, 'debug'));
    const binary = join(root, 'debug', 'host');
    const bootstrap = createNodeBootstrap({ commandCandidates: [binary], contractHash: 'v1' });
    function build(hash: string, value: string) {
      writeFileSync(
        binary,
        `#!${process.execPath}\nlet data='';process.stdin.on('data', x=>data+=x);process.stdin.on('end',()=>console.log(JSON.stringify({ok:true,result:JSON.parse(data).command==='__unikit_contract'?'${hash}':'${value}'})));\n`,
        { mode: 0o755 },
      );
    }
    try {
      build('v1', 'first');
      const first = await bootstrap.ready();
      assert.equal(await first.invoke('get'), 'first');
      build('v2', 'wrong version');
      await assert.rejects(first.invoke('write'), /binary changed after verification/);
      build('v1', 'replacement');
      writeFileSync(
        noticePath(binary),
        JSON.stringify({ hash: 'v1', revision: revisionOf(binary), pid: process.pid }),
      );
      const deadline = Date.now() + 3500;
      while ((await bootstrap.ready()) === first && Date.now() < deadline) await delay(50);
      assert.equal(await (await bootstrap.ready()).invoke('get'), 'replacement');
    } finally {
      bootstrap.dispose();
      rmSync(root, { recursive: true, force: true });
    }
  },
);

for (const command of ['./host', 'host']) {
  void processTest(
    `verified one-shot command ${command} rejects replacements in the child cwd`,
    async () => {
      const cwd = mkdtempSync(join(tmpdir(), 'unikit-verified-'));
      const binary = join(cwd, 'host');
      writeFileSync(
        binary,
        `#!${process.execPath}\nprocess.stdin.resume();process.stdin.on('end',()=>console.log('{"ok":true,"result":"v1"}'));`,
        { mode: 0o755 },
      );
      const bootstrap = createNodeBootstrap({
        command,
        contractHash: 'v1',
        spawnOptions: { cwd, env: { ...process.env, PATH: cwd } },
      });
      try {
        const engine = await bootstrap.ready();
        executable(binary);
        await assert.rejects(engine.invoke('write'), /binary changed after verification/);
      } finally {
        bootstrap.dispose();
        rmSync(cwd, { recursive: true, force: true });
      }
    },
  );
}

void processTest(
  'a dev build restores failed readiness without replaying the first command',
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'unikit-recover-'));
    const binary = join(root, 'debug', 'host');
    const bootstrap = createNodeBootstrap({ commandCandidates: [binary], contractHash: 'v1' });
    try {
      const { invoke } = await import('../types/index.js');
      await assert.rejects(invoke('write'), /No Unikit Node runtime/);
      mkdirSync(join(root, 'debug'));
      writeFileSync(
        binary,
        `#!${process.execPath}\nconst fs=require('node:fs');let data='';process.stdin.on('data',x=>data+=x);process.stdin.on('end',()=>{fs.appendFileSync(${JSON.stringify(join(root, 'calls'))},JSON.parse(data).command);console.log('{"ok":true,"result":"v1"}');});`,
        { mode: 0o755 },
      );
      writeFileSync(
        noticePath(binary),
        JSON.stringify({ hash: 'v1', revision: revisionOf(binary), pid: process.pid }),
      );
      const deadline = Date.now() + 3500;
      while (bootstrap.state !== 'ready' && Date.now() < deadline) await delay(50);
      assert.equal(bootstrap.state, 'ready');
      assert.equal(readFileSync(join(root, 'calls'), 'utf8'), '__unikit_contract');
    } finally {
      bootstrap.dispose();
      rmSync(root, { recursive: true, force: true });
    }
  },
);

for (const kind of ['string', 'URL'] as const) {
  void processTest(
    `relative runtime candidates invoke successfully with a ${kind} child cwd`,
    async () => {
      const root = mkdtempSync(join(tmpdir(), 'unikit-node-runtime cwd-'));
      const candidate = join(root, 'runtime');
      executable(candidate);
      const cwd = kind === 'URL' ? pathToFileURL(root) : root;
      const options = { commandCandidates: ['./runtime'], spawnOptions: { cwd } };
      const bootstrap = createNodeBootstrap(options);
      try {
        assert.deepEqual(nodeRuntimeCandidates(options), [candidate]);
        const result = await (
          await bootstrap.ready()
        ).invoke<{ value: number; cwd: string }>('ping');
        assert.deepEqual(result, { value: 42, cwd: realpathSync(root) });
      } finally {
        bootstrap.dispose();
        rmSync(root, { recursive: true, force: true });
      }
    },
  );
}

void test('inferred Cargo binaries are searched from the requested child directory', () => {
  const root = mkdtempSync(join(tmpdir(), 'unikit-node-inferred-cwd-'));
  const cwd = join(root, 'apps/client space');
  const binaryName = 'unikit-cwd-example';
  const binary = join(
    root,
    'target/debug',
    binaryName + (process.platform === 'win32' ? '.exe' : ''),
  );
  mkdirSync(cwd, { recursive: true });
  mkdirSync(join(root, 'target/debug'), { recursive: true });
  writeFileSync(binary, 'runtime fixture');
  try {
    assert.deepEqual(
      nodeRuntimeCandidates({ binaryName, spawnOptions: { cwd: pathToFileURL(cwd) } }),
      [binary],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test('missing-runtime diagnostics identify the requested cwd and exact checked candidate', () => {
  const root = mkdtempSync(join(tmpdir(), 'unikit-node-missing-cwd-'));
  try {
    assert.throws(
      () =>
        resolveNodeRuntime({
          commandCandidates: ['./missing-runtime'],
          spawnOptions: { cwd: root },
        }),
      (error: unknown) => {
        assert.ok(error instanceof UnikitCommandError);
        assert.equal(error.code, 'transport.unavailable');
        assert.ok(error.message.includes(root), error.message);
        assert.ok(error.message.includes(join(root, 'missing-runtime')), error.message);
        assert.match(error.message, /UNIKIT_NODE_BINARY/);
        return true;
      },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void processTest(
  'an explicit bare command still uses the child PATH rather than becoming a local filename',
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'unikit-node-path-command-'));
    const bin = join(root, 'bin');
    const cwd = join(root, 'app');
    mkdirSync(bin);
    mkdirSync(cwd);
    executable(join(bin, 'unikit-path-command'));
    const options = {
      command: 'unikit-path-command',
      spawnOptions: { cwd, env: { ...process.env, PATH: bin + ':' + process.env.PATH } },
    };
    const bootstrap = createNodeBootstrap(options);
    try {
      assert.deepEqual(nodeRuntimeCandidates(options), ['unikit-path-command']);
      assert.deepEqual(await (await bootstrap.ready()).invoke('ping'), {
        value: 42,
        cwd: realpathSync(cwd),
      });
    } finally {
      bootstrap.dispose();
      rmSync(root, { recursive: true, force: true });
    }
  },
);
