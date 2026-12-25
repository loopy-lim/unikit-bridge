import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [before, after, command] = process.argv.slice(2);
if (!before || !after || !command) {
  throw new Error(
    'Usage: node scripts/node-ndjson-bench.mjs <old-node-loop.js> <new-node-loop.js> <release-loop-stdio>',
  );
}
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const adapters = await Promise.all([before, after].map((file) => import(pathToFileURL(file))));
const warmup = 15;
const rounds = [];
for (const [bytes, iterations] of [
  [128, 500],
  [1048576, 40],
]) {
  const prefix = 'x'.repeat(bytes - 4);
  for (let round = 0; round < 5; round++) {
    for (const [side, adapter] of adapters.entries()) {
      const transport = adapter.createNodeLoopTransport({ command });
      const samples = [];
      try {
        for (let i = 0; i < iterations + warmup; i++) {
          const value = prefix + String(i).padStart(4, '0');
          const start = performance.now();
          const result = await transport.invoke('benchEchoString', { value });
          const ms = performance.now() - start;
          assert.equal(result.value, value);
          if (i >= warmup) samples.push(ms);
        }
      } finally {
        transport.dispose();
      }
      samples.sort((a, b) => a - b);
      const percentile = (p) => samples[Math.ceil(iterations * p) - 1];
      rounds.push({
        bytes,
        iterations,
        round,
        side,
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
      });
    }
  }
}
console.log(
  JSON.stringify({
    node: process.version,
    before: hash(before),
    after: hash(after),
    runtime: hash(command),
    warmup,
    rounds,
  }),
);
