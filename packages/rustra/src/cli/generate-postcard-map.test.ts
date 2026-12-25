import { expect, test } from 'bun:test';
import ts from 'typescript';
import { generateFieldDecodeExpr } from './generate-postcard-decode.js';
import { generateCollectionEncodeExpr } from './generate-postcard-encode-collections.js';

for (const kind of ['vec_bool', 'set_bool', 'vec_f64', 'set_f64']) {
  test(`${kind} writes a single little-endian payload in iteration order`, () => {
    const code = generateCollectionEncodeExpr(kind, 'input', '');
    const js = ts.transpile(`const parts = []; ${code} return parts;`, {
      target: ts.ScriptTarget.ES2022,
    });
    const encode = new Function('input', '_pcEncodeVarint', js);
    const float = kind.endsWith('f64');
    const values = float ? [-0, -1.25, Infinity, 42] : [true, false];
    const input = kind.startsWith('set') ? new Set<number | boolean>(values) : values;
    const bytes = Buffer.alloc(values.length * (float ? 8 : 1));
    Array.from<number | boolean>(input).forEach((value, i) => {
      if (float) bytes.writeDoubleLE(Number(value), i * 8);
      else bytes[i] = Number(value);
    });
    const prefix = (n: number) => Uint8Array.of(n);
    expect(encode(input, prefix)).toEqual([prefix(values.length), new Uint8Array(bytes)]);
    expect(encode([], prefix)).toEqual([prefix(0)]);
  });
}
test('nested typed string map decoder typechecks without weakening the DTO', () => {
  const expression = generateFieldDecodeExpr(
    { name: 'metadata', kind: 'map_string' },
    '_obj.metadata',
    {},
    '',
  );
  const text = `declare const u8: Uint8Array; declare let offset: number;
 declare function _pcDecodeVarint(a: Uint8Array,b: number): {value:number;bytesRead:number};
 declare function _pcDecodeString(a: Uint8Array,b: number): {value:string;bytesRead:number};
 const _obj: {metadata:Record<string,string>}={metadata:{}};
 ${expression}`;
  const filename = '/virtual-nested-map.ts';
  const options = { strict: true, noEmit: true, target: ts.ScriptTarget.ESNext };
  const host = ts.createCompilerHost(options),
    original = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version, onError, create) =>
    name === filename
      ? ts.createSourceFile(name, text, version, true)
      : original(name, version, onError, create);
  const program = ts.createProgram([filename], options, host);
  expect(
    ts
      .getPreEmitDiagnostics(program)
      .filter((d) => d.file?.fileName === filename)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' ')),
  ).toEqual([]);
});
