import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compileFormula } from './formula.mjs';

const runtime = await WebAssembly.compile(await readFile(new URL('../public/playground-engine.wasm', import.meta.url)));
assert.deepEqual(WebAssembly.Module.imports(runtime), [{ module: 'formula', name: 'eval', kind: 'function' }]);
await assert.rejects(WebAssembly.instantiate(runtime, { formula: {} }), WebAssembly.LinkError);

const inputs = [[20, 22], [-6, 7], [0, 0], [-2147483648, -2147483648], [2147483647, -2147483648]];
for (const operator of ['add', 'multiply']) {
  for (const offset of [-999999, -8193, -8192, -65, -64, -1, 0, 63, 64, 8191, 8192, 999999]) {
    const formula = compileFormula(operator, offset);
    assert.match(formula.text, new RegExp(`i64\\.const ${offset}\\n`));
    const { instance } = await WebAssembly.instantiate(formula.bytes);
    const linked = await WebAssembly.instantiate(runtime, { formula: instance.exports });
    for (const [left, right] of inputs) {
      const a = BigInt(left);
      const b = BigInt(right);
      const expected = (operator === 'add' ? a + b : a * b) + BigInt(offset);
      assert.equal(instance.exports.eval(left, right), expected);
      assert.equal(linked.exports.run_command(left, right), expected);
    }
  }
}
assert.notDeepEqual(compileFormula('add', 0).bytes, compileFormula('multiply', 0).bytes);
assert.notDeepEqual(compileFormula('add', 0).bytes, compileFormula('add', 1).bytes);
assert.throws(() => compileFormula('add', 1000000), RangeError);
assert.throws(() => compileFormula('multiply', -1.5), RangeError);
assert.throws(() => compileFormula('unknown', 0), RangeError);
console.log('Browser WASM emitter and rustra import: 120 linked results verified');
