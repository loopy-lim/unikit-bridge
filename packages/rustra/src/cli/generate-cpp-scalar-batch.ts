import { commandFunctionName } from './codegen.js';
import type { CppCommandSets } from './generate-cpp-output-types.js';
import { directCppProperty } from './generate-cpp-properties.js';

export function appendScalarBatchCodecs(lines: string[], { rawCommands }: CppCommandSets) {
  lines.push(
    `template<uint16_t Id, auto Encode, size_t N>`,
    `static void encode_rows(Runtime& rt, std::vector<Value>& inputs, uint8_t* rows, const std::array<PropNameID, N>& names) {`,
    `  for (size_t i = 0; i < inputs.size(); ++i) {`,
    `    rc::Writer writer;`,
    `    auto item = std::move(inputs[i]).asObject(rt);`,
    `    Encode(rt, item, writer, names.data());`,
    `    if (writer.size() > scalar_batch_stride - 3) throw JSError(rt, "UnikitJSI: invalid scalar batch input");`,
    `    auto* row = rows + i * scalar_batch_stride;`,
    `    row[0] = static_cast<uint8_t>(writer.size() + 2);`,
    `    row[1] = Id & 0xff; row[2] = Id >> 8;`,
    `    std::memcpy(row + 3, writer.data(), writer.size());`,
    `  }`,
    `}`,
    `void encode_scalar_batch(Runtime& rt, uint16_t id, const Array& inputs, size_t count, uint8_t* rows) {`,
    `  std::vector<Value> snapshot;`,
    `  snapshot.reserve(count);`,
    `  for (size_t i = 0; i < count; ++i) snapshot.emplace_back(inputs.getValueAtIndex(rt, i));`,
    `  switch (id) {`,
  );
  for (const { cmd, shape } of rawCommands) {
    const names = shape.inputFields.map((field) => directCppProperty(field.name));
    lines.push(
      `    case ${cmd.commandId}: return encode_rows<${cmd.commandId}, encode_body_${commandFunctionName(cmd.name)}, ${names.length}>(rt, snapshot, rows, {${names.join(', ')}});`,
    );
  }
  lines.push(
    `    default: throw JSError(rt, "UnikitJSI: no scalar batch input codec");`,
    `  }`,
    `}`,
    `template<auto Decode, size_t N>`,
    `static Array decode_rows(Runtime& rt, const uint8_t* rows, size_t count, const std::array<PropNameID, N>& names) {`,
    `  Array results(rt, count);`,
    `  for (size_t i = 0; i < count; ++i) {`,
    `    const auto* row = rows + i * scalar_batch_stride;`,
    `    if (row[0] < 8 || row[0] >= scalar_batch_stride || row[1] != 1) throw JSError(rt, "UnikitJSI: invalid scalar batch output");`,
    `    rc::Reader reader(row + 9, row[0] - 8);`,
    `    Object result(rt);`,
    `    results.setValueAtIndex(rt, i, Decode(rt, result, reader, names.data()));`,
    `  }`,
    `  return results;`,
    `}`,
    `Array decode_scalar_batch(Runtime& rt, uint16_t id, const uint8_t* rows, size_t count) {`,
    `  switch (id) {`,
  );
  for (const { cmd, shape } of rawCommands) {
    const field = shape.outputField;
    lines.push(
      `    case ${cmd.commandId}: return decode_rows<decode_body_${commandFunctionName(cmd.name)}, ${field ? 1 : 0}>(rt, rows, count, {${field ? directCppProperty(field.name) : ''}});`,
    );
  }
  lines.push(
    `    default: throw JSError(rt, "UnikitJSI: no scalar batch output codec");`,
    `  }`,
    `}`,
    ``,
  );
}
