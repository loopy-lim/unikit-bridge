import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { configure, ensureConfigured, invoke } from '../types/index.js';
import { createNodeBootstrap, type NodeProcessTransport } from './index.js';

const processTest = process.versions.bun ? test.skip : test;
const script = String.raw`
  const readline = require('node:readline');
  let count = 0;
  const events = [];
  readline.createInterface({ input: process.stdin }).on('line', (line) => {
    const { id, command } = JSON.parse(line);
    let response;
    if (command === '__unikit_contract') response = { result: 'valid-contract' };
    else if (command === '__unikit_capabilities') response = { result: { events: 'polling' } };
    else if (command === '__drainEvents') response = { events: events.splice(0) };
    else {
      events.push({ name: 'tick', payload: ++count });
      response = { result: { count, pid: process.pid } };
    }
    process.stdout.write(JSON.stringify({ id, ok: true, ...response }) + '\n');
  });
`;

void processTest('persistent calls and polling keep Node alive only while needed', () => {
  const client = `
    import assert from 'node:assert/strict';
    import { createNodeBootstrap } from ${JSON.stringify(new URL('./index.js', import.meta.url))};
    const bootstrap = createNodeBootstrap({
      command: process.execPath, args: ['-e', ${JSON.stringify(script)}], persistent: true,
    });
    const engine = await bootstrap.ready();
    const first = await engine.invoke('emit');
    const lastEvent = new Promise(resolve => {
      const unsubscribe = bootstrap.subscribeEvent('tick', count => {
        if (count !== 3) return;
        unsubscribe();
        resolve(count);
      });
    });
    const results = await Promise.all([engine.invoke('emit'), engine.invoke('emit')]);
    assert.deepEqual(results, [2, 3].map(count => ({ count, pid: first.pid })));
    await lastEvent;
    const final = await engine.invoke('emit');
    assert.deepEqual(final, { count: 4, pid: first.pid });
    console.log('complete');
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', client], {
    encoding: 'utf8',
    timeout: 5_000,
  });
  assert.equal(result.status, 0, result.stderr || String(result.error));
  assert.equal(result.stdout.trim(), 'complete');
});

void processTest(
  'a persistent bootstrap shares command state and emitted events in one runtime',
  async () => {
    configure({ invoke: async <T>() => null as T });
    const options = {
      command: process.execPath,
      args: ['-e', script],
      contractHash: 'valid-contract',
      persistent: true,
    };
    const bootstrap = createNodeBootstrap(options);
    const events: unknown[] = [];
    try {
      const unsubscribe = bootstrap.subscribeEvent('tick', (payload) => events.push(payload));
      const engine = await bootstrap.ready();
      assert.equal(engine.supports?.batch, 'per-entry');
      const first = await engine.invoke<{ count: number; pid: number }>('emit');
      const second = await engine.invoke<{ count: number; pid: number }>('emit');
      assert.deepEqual([first.count, second.count], [1, 2]);
      assert.equal(first.pid, second.pid);
      await waitFor(() => events.length === 2);
      assert.deepEqual(events, [1, 2]);
      unsubscribe();
      const after = await engine.invokeBatch<{ count: number }>([
        { command: 'emit' },
        { command: 'emit' },
      ]);
      assert.deepEqual(
        after.map(({ count }) => count),
        [3, 4],
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
      assert.deepEqual(events, [1, 2]);
    } finally {
      bootstrap.dispose();
    }
  },
);

void processTest(
  'subscribing after a generated call initializes the runtime attaches immediately',
  async () => {
    configure({ invoke: async <T>() => null as T });
    const bootstrap = createNodeBootstrap({
      command: process.execPath,
      args: ['-e', script],
      persistent: true,
    });
    const events: unknown[] = [];
    try {
      const engine = await ensureConfigured();
      bootstrap.subscribeEvent('tick', (payload) => events.push(payload));
      await engine.invoke('emit');
      await waitFor(() => events.length === 1);
      assert.deepEqual(events, [1]);
    } finally {
      bootstrap.dispose();
    }
  },
);

async function waitFor(predicate: () => boolean) {
  const deadline = Date.now() + 2_000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('event delivery timed out');
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

void test('an old bootstrap unsubscribe cannot remove a replacement using the same callback', async () => {
  configure({ invoke: async <T>() => null as T });
  const handlers = new Set<(event: { name: string; payload: string }) => void>();
  const transport: NodeProcessTransport & {
    onPushEvent(handler: (event: { name: string; payload: string }) => void): () => void;
  } = {
    invoke: async () => null,
    getContractHash: async () => '',
    pid: null,
    dispose() {
      handlers.clear();
    },
    onPushEvent(handler) {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
  };
  const bootstrap = createNodeBootstrap({ createTransport: () => transport });
  const seen: unknown[] = [];
  const callback = (payload: never) => seen.push(payload);
  try {
    await bootstrap.ready();
    const old = bootstrap.subscribeEvent('tick', callback);
    old();
    const next = bootstrap.subscribeEvent('tick', callback);
    old();
    for (const handler of handlers) handler({ name: 'tick', payload: '1' });
    assert.deepEqual(seen, [1]);
    next();
  } finally {
    bootstrap.dispose();
  }
});

void test('persistent batch negotiation preserves arguments, options and failure boundaries', async () => {
  const calls: string[] = [];
  const bootstrap = createNodeBootstrap({
    persistent: true,
    createTransport: () => ({
      pid: null,
      dispose() {},
      getContractHash: async () => 'valid-contract',
      invoke(command, args) {
        if (command === '__unikit_capabilities') return { events: 'polling', batch: 'invoke-v1' };
        calls.push(command);
        if (command !== '__unikit_batch') return args;
        assert.deepEqual(args, [
          { command: 'first', args: null },
          { command: 'next', args: {} },
        ]);
        return calls.length === 1 ? [null, {}] : [];
      },
    }),
  });
  try {
    const engine = await bootstrap.ready();
    assert.equal(engine.supports?.batch, 'single-crossing');
    const entries = [{ command: 'first', args: null }, { command: 'next' }];
    assert.deepEqual(await engine.invokeBatch([]), []);
    assert.deepEqual(await engine.invokeBatch(entries), [null, {}]);
    await assert.rejects(engine.invokeBatch(entries), { code: 'invoke.malformed' });
    await engine.invokeBatch([{ command: 'deadline', options: { timeoutMs: 500 } }]);
    await assert.rejects(
      engine.invokeBatch([{ command: 'cancel', options: { signal: AbortSignal.abort() } }]),
      { code: 'cancelled' },
    );
    await engine.invokeBatch([{ command: '__unikit_contract' }]);
    assert.deepEqual(calls, ['__unikit_batch', '__unikit_batch', 'deadline', '__unikit_contract']);
  } finally {
    bootstrap.dispose();
  }
});

const batchHost = String.raw`
  const requests = [];
  require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
    const { id, command, args } = JSON.parse(line);
    let result;
    if (command === '__unikit_capabilities') {
      result = { events: 'polling', batch: 'invoke-v1', autoBatch: process.argv[1] };
    } else if (command === '__requests') {
      result = requests.splice(0);
    } else if (command === '__unikit_batch_settled') {
      requests.push(args.map(entry => entry.command));
      result = args.map(entry => ({ id: entry.id, ok: true, result: entry.args }));
      if (args[0].command === 'wrongId') result.reverse();
      if (args[0].command === 'short') result.pop();
    } else {
      requests.push(command);
      result = args;
    }
    console.log(JSON.stringify({ id, ok: true, result }));
  });
`;

function startBatchHost(version = 'settled-v1') {
  return createNodeBootstrap({
    command: process.execPath,
    args: ['-e', batchHost, version],
    persistent: true,
  });
}

void processTest(
  'ordinary calls share a negotiated request from cold start and respect ordering barriers',
  async () => {
    const bootstrap = startBatchHost();
    try {
      assert.deepEqual(await Promise.all([invoke('a', null), invoke('b', 2)]), [null, 2]);
      const input = { n: 1 };
      const calls = [
        invoke('c', input),
        invoke('d'),
        invoke('deadline', {}, { timeoutMs: 1000 }),
        invoke('signal', {}, { signal: new AbortController().signal }),
        invoke('e'),
        invoke('f'),
        invoke('large', 'x'.repeat(1024)),
        invoke('g'),
      ];
      input.n++;
      const observed = invoke('__requests');
      assert.deepEqual((await Promise.all(calls))[0], { n: 1 });
      assert.deepEqual(await observed, [
        ['a', 'b'],
        ['c', 'd'],
        'deadline',
        'signal',
        ['e', 'f'],
        'large',
        'g',
      ]);
      await invoke('one');
      await invoke('two');
      assert.deepEqual(await invoke('__requests'), ['one', 'two']);
    } finally {
      bootstrap.dispose();
    }
  },
);

void processTest(
  'automatic batches are bounded, drain on reload and never replay malformed replies',
  async () => {
    const bootstrap = startBatchHost();
    try {
      const engine = await bootstrap.ready();
      const inputs = Array.from({ length: 257 }, (_, i) => i);
      assert.deepEqual(await Promise.all(inputs.map((n) => engine.invoke('echo', n))), inputs);
      assert.deepEqual(await invoke('__requests'), [Array(256).fill('echo'), 'echo']);
      for (const command of ['wrongId', 'short']) {
        await Promise.all(
          [command, 'other'].map((name) =>
            assert.rejects(invoke(name), { code: 'invoke.malformed' }),
          ),
        );
        assert.deepEqual(await invoke('__requests'), [[command, 'other']]);
      }
      const pending = Promise.all([engine.invoke('x', 1), engine.invoke('y', 2)]);
      await Promise.all([bootstrap.reload(), pending]);
      assert.deepEqual(await pending, [1, 2]);
      const queued = [invoke('x'), invoke('y')];
      bootstrap.dispose();
      await Promise.all(
        queued.map((call) => assert.rejects(call, { code: 'transport.unavailable' })),
      );
    } finally {
      bootstrap.dispose();
    }
  },
);

void processTest(
  'invoke-v1 alone never opts ordinary calls into a shared failure boundary',
  async () => {
    const bootstrap = startBatchHost('unknown');
    try {
      await Promise.all([invoke('a'), invoke('b')]);
      assert.deepEqual(await invoke('__requests'), ['a', 'b']);
    } finally {
      bootstrap.dispose();
    }
  },
);

void processTest(
  'persistent readiness rejects a silent runtime within its configured deadline',
  async () => {
    configure({ invoke: async <T>() => null as T });
    const options = {
      command: process.execPath,
      args: ['-e', 'process.stdin.resume()'],
      contractHash: 'expected',
      persistent: true,
      readinessTimeoutMs: 20,
    };
    const bootstrap = createNodeBootstrap(options);
    const attempt = bootstrap.ready().catch((error: unknown) => error);
    try {
      const result = await Promise.race([
        attempt,
        new Promise((resolve) => setTimeout(() => resolve('still waiting'), 150)),
      ]);
      assert.ok(result instanceof Error, String(result));
      assert.match(result.message, /timed out/);
    } finally {
      bootstrap.dispose();
      await attempt;
    }
  },
);
