import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const binary = await readFile(new URL('../../target/site-playground/wasm32-unknown-unknown/release/rustra_playground.wasm', import.meta.url));
const { instance } = await WebAssembly.instantiate(binary);
const run = instance.exports.run_command;

if (process.argv[2] === 'add') {
  assert.equal(run(20, 22), 42n);
  assert.equal(run(-2147483648, -2147483648), -4294967296n);
} else {
  assert.equal(run(-6, 7), -37n);
  assert.equal(run(-2147483648, -2147483648), 4611686018427387909n);
}
console.log(`Rustra WASM: ${process.argv[2]} passed`);
