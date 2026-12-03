import assert from 'node:assert/strict';
import { test } from 'bun:test';
import process from 'node:process';
import { runTauriBenchmark } from './benchmark.mjs';

const validReceipt = {
  runtime: 'controlled runner peer',
  results: [{ name: 'tauri-generated-webview-ipc', correctness: true }],
};

test('runner consumes progress without mistaking it for the final benchmark receipt', async () => {
  const stages = [];
  const script = `
    const send = body => fetch(process.env.UNIKIT_BENCH_RECEIPT_URL, {
      method:'POST', headers:{'content-type':'application/json','x-unikit-benchmark':'receipt-v1'},
      body:JSON.stringify(body)
    });
    const preflight = origin => fetch(process.env.UNIKIT_BENCH_RECEIPT_URL, {method:'OPTIONS', headers:{origin}});
    const allowed = await preflight('tauri://localhost');
    if (allowed.headers.get('access-control-allow-origin') !== 'tauri://localhost') throw Error('missing Tauri origin');
    if ((await preflight('https://example.org')).status !== 403) throw Error('unexpected origin accepted');
    if ((await send({})).status !== 400) throw Error('unexpected receipt accepted');
    await send({type:'progress',stage:'first-call',completedCalls:1,averageNs:123.5});
    await send(${JSON.stringify(validReceipt)});
    setInterval(()=>{},1000);
  `;
  const receipt = await runTauriBenchmark({
    binary: process.execPath,
    args: ['--eval', script],
    port: 0,
    timeoutMs: 3000,
    onProgress: (progress) => stages.push(progress),
  });
  assert.deepEqual(stages, [
    { type: 'progress', stage: 'first-call', completedCalls: 1, averageNs: 123.5 },
  ]);
  assert.deepEqual(receipt, validReceipt);
});

test('runner forwards a native window checkpoint without exposing unrelated app output', async () => {
  const checkpoints = [];
  const script = `
    console.error('unrelated app output');
    process.stderr.write('UNIKIT_TAURI_BENCH_NA');
    process.stderr.write('TIVE=window-ready visible=true focused=true\\n');
    await fetch(process.env.UNIKIT_BENCH_RECEIPT_URL,{method:'POST',headers:{'content-type':'application/json','x-unikit-benchmark':'receipt-v1'},body:JSON.stringify(${JSON.stringify(validReceipt)})});
    setInterval(()=>{},1000);
  `;
  await runTauriBenchmark({
    binary: process.execPath,
    args: ['--eval', script],
    port: 0,
    timeoutMs: 3000,
    onNativeCheckpoint: (line) => checkpoints.push(line),
  });
  assert.deepEqual(checkpoints, [
    'UNIKIT_TAURI_BENCH_NATIVE=window-ready visible=true focused=true',
  ]);
});

test('runner reports an app exit before receipt with its diagnostics', async () => {
  await assert.rejects(
    runTauriBenchmark({
      binary: process.execPath,
      args: ['--eval', 'console.error("native boot failed");process.exit(7)'],
      port: 0,
      timeoutMs: 3000,
    }),
    /exited.*7.*native boot failed/s,
  );
});

test('runner reports a spawn failure without an unhandled child error', async () => {
  await assert.rejects(
    runTauriBenchmark({
      binary: '/private/tmp/unikit-nonexistent-benchmark-app',
      port: 0,
      timeoutMs: 3000,
    }),
    /launch.*ENOENT/s,
  );
});

test('runner timeout identifies the last WebView checkpoint', async () => {
  const script = `
    await fetch(process.env.UNIKIT_BENCH_RECEIPT_URL,{method:'POST',headers:{'content-type':'application/json','x-unikit-benchmark':'receipt-v1'},body:JSON.stringify({type:'progress',stage:'webview-ready'})});
    setInterval(()=>{},1000);
  `;
  await assert.rejects(
    runTauriBenchmark({
      binary: process.execPath,
      args: ['--eval', script],
      port: 0,
      timeoutMs: 1000,
      onProgress() {},
    }),
    /timed out.*webview-ready/s,
  );
});

test('runner rejects an invalid deadline before launching the app', async () => {
  for (const timeoutMs of [0, Number.NaN, 600001]) {
    await assert.rejects(runTauriBenchmark({ timeoutMs }), /timeout.*1000.*600000/s);
  }
});

const waylandError =
  'Gdk-Message: 12:00:00.000: Error 71 (Protocol error) dispatching to Wayland display.';
const multiResultReceipt = {
  ...validReceipt,
  results: [...validReceipt.results, { name: 'second-result', correctness: true }],
};

function rendererFixture({ diagnostic = waylandError, succeed = 'never', env, ...options } = {}) {
  const attempts = [];
  const script = `
    const setting = process.env.WEBKIT_DISABLE_DMABUF_RENDERER ?? 'unset';
    console.error('UNIKIT_TAURI_BENCH_NATIVE=' + setting);
    if (setting !== ${JSON.stringify(succeed)}) {
      console.error(${JSON.stringify(diagnostic)});
      process.exit(7);
    }
    await fetch(process.env.UNIKIT_BENCH_RECEIPT_URL, {method:'POST',
      headers:{'content-type':'application/json','x-unikit-benchmark':'receipt-v1'},
      body:JSON.stringify(${JSON.stringify(multiResultReceipt)})});
    setInterval(()=>{},1000);
  `;
  const receipt = runTauriBenchmark({
    binary: process.execPath,
    args: ['--eval', script],
    port: 0,
    timeoutMs: 3000,
    env: {
      GDK_BACKEND: 'wayland',
      WAYLAND_DISPLAY: 'fixture',
      WEBKIT_DISABLE_DMABUF_RENDERER: undefined,
      ...env,
    },
    onNativeCheckpoint: (line) => attempts.push(line.slice('UNIKIT_TAURI_BENCH_NATIVE='.length)),
    ...options,
  });
  return { attempts, receipt };
}

const linuxTest = process.platform === 'linux' ? test : test.skip;

linuxTest('opted-in Wayland retry disables DMABUF and labels each fallback result', async () => {
  const { attempts, receipt } = rendererFixture({ waylandFallback: true, succeed: '1' });
  assert.deepEqual(await receipt, {
    ...multiResultReceipt,
    results: multiResultReceipt.results.map((result) => ({
      ...result,
      rendererFallback: 'wayland-dmabuf-disabled',
    })),
  });
  assert.deepEqual(attempts, ['unset', '1']);
});

linuxTest(
  'successful first attempt keeps the original receipt even when fallback is enabled',
  async () => {
    const { attempts, receipt } = rendererFixture({ waylandFallback: true, succeed: 'unset' });
    assert.deepEqual(await receipt, multiResultReceipt);
    assert.deepEqual(attempts, ['unset']);
  },
);

for (const [name, options, expectedAttempts] of [
  ['default path never retries', {}, ['unset']],
  [
    'explicit renderer setting prevents retry',
    { waylandFallback: true, env: { WEBKIT_DISABLE_DMABUF_RENDERER: '0' } },
    ['0'],
  ],
  [
    'unrelated exit never retries',
    { waylandFallback: true, diagnostic: 'unrelated native failure' },
    ['unset'],
  ],
  ['persistent protocol error retries only once', { waylandFallback: true }, ['unset', '1']],
]) {
  linuxTest(name, async () => {
    const { attempts, receipt } = rendererFixture(options);
    await assert.rejects(receipt, /exited.*7/s);
    assert.deepEqual(attempts, expectedAttempts);
  });
}
