import { types } from 'node:util';
import { UnikitCommandError, type FrameCodec } from '../types/index.js';
import type { NodeBootstrapOptions } from './node-core.js';

export type MixedOptions = Pick<
  NodeBootstrapOptions,
  'frameInputs' | 'frameCodecs' | 'contractHash'
>;
export type MixedRequest = {
  id: number;
  codec: FrameCodec<unknown, unknown>;
  bytes: Uint8Array;
  scratch?: Uint8Array;
};

function accepts(type: string, value: unknown) {
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'string')
    return typeof value === 'string' && value.length <= 256 && !/[\ud800-\udfff]/u.test(value);
  if (typeof value !== 'number' || !Number.isInteger(value)) return false;
  if (type === 'int32') return value >= -2147483648 && value <= 2147483647;
  return type === 'uint32' && value >= 0 && value <= 4294967295;
}

export function encodeMixedRequest(
  options: MixedOptions,
  id: number,
  command: string,
  args: unknown,
  pool?: Uint8Array[],
): MixedRequest | undefined {
  const fields = options.frameInputs?.get(command);
  const codec = options.frameCodecs?.get(command);
  if (!fields || !codec || id > 0xffffffff || command.startsWith('__')) return;
  if (!args || typeof args !== 'object' || types.isProxy(args) || 'toJSON' in args) return;
  if (Array.isArray(fields)) {
    if (
      !Array.isArray(args) ||
      args.length !== fields.length ||
      Object.getPrototypeOf(args) !== Array.prototype
    )
      return;
    for (let i = 0; i < fields.length; i++) {
      const descriptor = Object.getOwnPropertyDescriptor(args, i);
      if (!descriptor || !accepts(fields[i]!, descriptor.value)) return;
    }
  } else {
    if (
      Object.getPrototypeOf(args) !== Object.prototype ||
      Object.keys(args).length !== Object.keys(fields).length
    )
      return;
    for (const key of Object.keys(fields)) {
      const descriptor = Object.getOwnPropertyDescriptor(args, key);
      if (!descriptor?.enumerable || !accepts(fields[key]!, descriptor.value)) return;
    }
  }
  const scratch = pool && codec.encodeInto ? (pool.pop() ?? new Uint8Array(64)) : undefined;
  const bytes = codec.encodeInto
    ? codec.encodeInto(args, scratch)
    : new Uint8Array(codec.encode(args));
  if (
    bytes.length < 2 ||
    bytes.length > 1024 * 1024 ||
    (bytes[0]! | (bytes[1]! << 8)) !== codec.commandId
  )
    throw new UnikitCommandError('command.invalid_args', 'Invalid encoded Node frame');
  return { id, bytes, codec, scratch };
}

export function encodeFrameGroup(requests: MixedRequest[], pool: Uint8Array[]) {
  let size = 3;
  for (const request of requests) size += 8 + request.bytes.length;
  const buffer = Buffer.allocUnsafe(size);
  buffer[0] = 0;
  buffer.writeUInt16LE(requests.length, 1);
  let offset = 3;
  for (const { id, bytes, scratch } of requests) {
    buffer.writeUInt32LE(id, offset);
    buffer.writeUInt32LE(bytes.length, offset + 4);
    buffer.set(bytes, offset + 8);
    if (scratch && pool.length < 256) pool.push(scratch);
    offset += 8 + bytes.length;
  }
  return buffer;
}

export function mixedFrameReader(accept: (id: number, body: Uint8Array) => void) {
  const header = Buffer.allocUnsafe(9);
  let received = 0;
  let id = 0;
  let body: Uint8Array | undefined;
  return (chunk: Buffer, offset: number): number => {
    if (!body) {
      if (!received && chunk[offset] !== 0) return offset;
      let length: number;
      if (!received && chunk.length - offset >= 9) {
        id = chunk.readUInt32LE(offset + 1);
        length = chunk.readUInt32LE(offset + 5);
        offset += 9;
      } else {
        const copied = chunk.copy(header, received, offset, offset + 9 - received);
        received += copied;
        offset += copied;
        if (received < 9) return offset;
        received = 0;
        id = header.readUInt32LE(1);
        length = header.readUInt32LE(5);
      }
      if (length < 8 || length > 1024 * 1024 + 8)
        throw new UnikitCommandError('invoke.malformed', 'Invalid Node frame length');
      if (chunk.length - offset >= length) {
        accept(id, new Uint8Array(chunk.buffer, chunk.byteOffset + offset, length));
        return offset + length;
      }
      body = new Uint8Array(length);
    }
    const copied = chunk.copy(body, received, offset);
    received += copied;
    if (received === body.length) {
      accept(id, body);
      received = 0;
      body = undefined;
    }
    return offset + copied;
  };
}
