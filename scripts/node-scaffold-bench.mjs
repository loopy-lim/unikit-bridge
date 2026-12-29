import assert from 'node:assert/strict';
import { channel } from 'node:diagnostics_channel';
import { cpus, platform } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [oneShot, persistent, oldBinary, newBinary] = process.argv.slice(2);
if (!oneShot || !persistent || !oldBinary || !newBinary) {
  throw new Error(
    'Usage: node scripts/node-scaffold-bench.mjs <one-shot/node.js> <persistent/node.js> <old-release-bin> <new-release-bin>',
  );
}

const modes = [
  ['one-shot', oneShot, oldBinary],
  ['persistent', persistent, oldBinary],
  ['wire-batch', persistent, newBinary],
];
const calls = 1024;
const rounds = [];
for (let round = 0; round < 7; round++) {
  for (const [mode, entry, binary] of modes) {
    process.env.UNIKIT_NODE_BINARY = resolve(binary);
    const url = pathToFileURL(entry);
    url.searchParams.set('run', `${round}-${mode}`);
    const { echo, unikit } = await import(url.href);
    try {
      const engine = await unikit.ready();
      assert.equal(engine.supports.batch, mode === 'wire-batch' ? 'single-crossing' : 'per-entry');
      let spawns = 0;
      const countSpawn = () => spawns++;
      const children = channel('child_process');
      children.subscribe(countSpawn);
      try {
        assert.equal((await echo({ message: 'probe' })).message, 'probe');
        assert.equal(spawns, mode === 'one-shot' ? 1 : 0);
      } finally {
        children.unsubscribe(countSpawn);
      }
      for (const width of [1, 32]) {
        const inputs = Array.from({ length: calls + 64 }, (_, i) => ({
          command: echo.commandId,
          args: { message: `hello from TypeScript ${round}:${i}` },
        }));
        let start;
        for (let i = 0; i < inputs.length; i += width) {
          if (i === 64) start = performance.now();
          if (width === 1) {
            assert.equal((await echo(inputs[i].args)).message, inputs[i].args.message);
          } else {
            const results = await engine.invokeBatch(inputs.slice(i, i + width));
            assert.equal(results.length, width);
            for (let j = 0; j < width; j++) {
              assert.equal(results[j].message, inputs[i + j].args.message);
            }
          }
        }
        rounds.push({ round, mode, width, ms: performance.now() - start });
      }
    } finally {
      unikit.dispose();
    }
  }
}
process.env.UNIKIT_NODE_BINARY = resolve(newBinary);
const { echo, unikit } = await import(pathToFileURL(persistent).href);
const controlled = { calls: 32768, width: 32, rounds: [] };
try {
  const engine = await unikit.ready();
  assert.equal(engine.supports.batch, 'single-crossing');
  const inputs = Array.from({ length: controlled.calls + 64 }, (_, i) => ({
    message: `hello from TypeScript ${i}`,
  }));
  const entries = inputs.map((args) => ({ command: echo.commandId, args }));
  const variants = ['sequential', 'promiseAll', 'invokeBatch', 'generatedBatch'];
  for (let round = 0; round < 7; round++) {
    for (let offset = 0; offset < variants.length; offset++) {
      const mode = variants[(round + offset) % variants.length];
      const width = mode === 'sequential' ? 1 : controlled.width;
      let start;
      for (let i = 0; i < entries.length; i += width) {
        if (i === 64) start = performance.now();
        if (width === 1) {
          assert.equal((await engine.invoke(echo.commandId, inputs[i])).message, inputs[i].message);
          continue;
        }
        const results =
          mode === 'generatedBatch'
            ? await echo.batch(inputs.slice(i, i + width))
            : mode === 'invokeBatch'
              ? await engine.invokeBatch(entries.slice(i, i + width))
              : await Promise.all(
                  entries
                    .slice(i, i + width)
                    .map(({ command, args }) => engine.invoke(command, args)),
                );
        assert.equal(results.length, width);
        for (let j = 0; j < width; j++) assert.equal(results[j].message, inputs[i + j].message);
      }
      controlled.rounds.push({ round, mode, ms: performance.now() - start });
    }
  }
} finally {
  unikit.dispose();
}
console.log(
  JSON.stringify(
    {
      node: process.version,
      platform: platform(),
      cpu: cpus()[0].model,
      calls,
      rounds,
      controlled,
    },
    null,
    2,
  ),
);
