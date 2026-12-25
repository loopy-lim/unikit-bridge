import { COLLECTION_ELEMENT_ENCODER } from './generate-postcard-encoding-support.js';

export function generateCollectionEncodeExpr(
  kind: string,
  valueExpr: string,
  indent: string,
): string {
  const source = kind.startsWith('set_') ? `[...${valueExpr}]` : valueExpr;
  if (kind === 'vec_f64' || kind === 'set_f64' || kind === 'vec_bool' || kind === 'set_bool') {
    const float = kind.endsWith('_f64');
    return [
      `${indent}{`,
      `${indent}  const _arr = ${source};`,
      `${indent}  parts.push(_pcEncodeVarint(_arr.length));`,
      `${indent}  if (_arr.length) {`,
      `${indent}    const _data = new Uint8Array(_arr.length${float ? ' * 8' : ''});`,
      ...(float ? [`${indent}    const _view = new DataView(_data.buffer);`] : []),
      `${indent}    for (let _i = 0; _i < _arr.length; _i++) {`,
      `${indent}      ${float ? '_view.setFloat64(_i * 8, _arr[_i]!, true);' : '_data[_i] = _arr[_i]! ? 1 : 0;'}`,
      `${indent}    }`,
      `${indent}    parts.push(_data);`,
      `${indent}  }`,
      `${indent}}`,
    ].join('\n');
  }
  const element = COLLECTION_ELEMENT_ENCODER[kind];
  if (!element) return `${indent}// unsupported collection kind: ${kind}`;
  return `${indent}{\n${indent}  const _arr = ${source};\n${indent}  parts.push(_pcEncodeVarint(_arr.length));\n${indent}  for (let _i = 0; _i < _arr.length; _i++) {\n${indent}    parts.push(${element});\n${indent}  }\n${indent}}`;
}
