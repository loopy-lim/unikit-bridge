import type { JsonSchema, PackageSchema } from './schema.js';

function scalar(schema: JsonSchema) {
  if (
    schema.enum ||
    schema.const !== undefined ||
    schema.$ref ||
    schema.oneOf ||
    schema.anyOf ||
    schema.allOf
  )
    return;
  if (schema.type === 'boolean') return 'boolean';
  if (schema.type === 'string' && !schema.format) return 'string';
  if (schema.type === 'integer' && (schema.format === 'int32' || schema.format === 'uint32'))
    return schema.format;
  return;
}

function fields(schema: JsonSchema) {
  if (
    schema.type !== 'object' ||
    !schema.properties ||
    schema.additionalProperties ||
    schema.oneOf ||
    schema.anyOf ||
    schema.allOf
  )
    return;
  const entries = Object.entries(schema.properties);
  if (!entries.length || entries.length > 16) return;
  const result: Record<string, string> = Object.create(null);
  for (const [key, value] of entries) {
    const type = scalar(value);
    if (!type || !schema.required?.includes(key) || key === '__proto__') return;
    result[key] = type;
  }
  return result;
}

export function nodeFrameInputs(schema: PackageSchema | undefined) {
  if (schema?.fieldOrder !== 'declaration') return;
  const inputs: Array<[string, Record<string, string> | string[]]> = [];
  for (const { name, inputSchema, outputSchema, functionArgs } of schema.commands) {
    if (name.startsWith('__') || (!scalar(outputSchema) && !fields(outputSchema))) continue;
    const object = fields(inputSchema);
    if (object) inputs.push([name, object]);
    else if (
      functionArgs &&
      functionArgs <= 16 &&
      inputSchema.type === 'array' &&
      Array.isArray(inputSchema.items)
    ) {
      const types = inputSchema.items.map(scalar);
      if (types.length === functionArgs && types.every((type) => type !== undefined))
        inputs.push([name, types]);
    }
  }
  return inputs.length ? JSON.stringify(inputs) : undefined;
}
