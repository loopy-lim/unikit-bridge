const operators = {
  add: { opcode: 0x7c, wat: 'i64.add' },
  multiply: { opcode: 0x7e, wat: 'i64.mul' },
};

function signedLeb128(value) {
  const bytes = [];
  while (true) {
    const byte = value & 0x7f;
    value >>= 7;
    if ((value === 0 && (byte & 0x40) === 0) || (value === -1 && (byte & 0x40) !== 0)) {
      return [...bytes, byte];
    }
    bytes.push(byte | 0x80);
  }
}

function section(id, payload) {
  return [id, payload.length, ...payload];
}

/** @param {'add' | 'multiply'} operator @param {number} offset */
export function compileFormula(operator, offset) {
  if ((operator !== 'add' && operator !== 'multiply') || !Number.isInteger(offset) || Math.abs(offset) > 999999) {
    throw new RangeError('Expected add or multiply and an integer offset between -999999 and 999999');
  }

  const { opcode, wat } = operators[operator];
  const body = [
    0, 0x20, 0, 0xac, 0x20, 1, 0xac, opcode,
    0x42, ...signedLeb128(offset), 0x7c, 0x0b,
  ];
  const exportName = new TextEncoder().encode('eval');
  const bytes = Uint8Array.from([
    0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, [1, 0x60, 2, 0x7f, 0x7f, 1, 0x7e]),
    ...section(3, [1, 0]),
    ...section(7, [1, exportName.length, ...exportName, 0, 0]),
    ...section(10, [1, body.length, ...body]),
  ]);
  const text = `(module
  (func (export "eval") (param i32 i32) (result i64)
    local.get 0
    i64.extend_i32_s
    local.get 1
    i64.extend_i32_s
    ${wat}
    i64.const ${offset}
    i64.add))`;
  return { bytes, text };
}
