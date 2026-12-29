import { createAutoBatch, individual, snapshotSmallInput } from './auto-batch.js';
import { UnikitCommandError } from './errors.js';
import { payloadTooLargeError, tier2Outcome } from './frame-engine-contract.js';
import {
  CODEC_TYPED,
  invokeByIdSync,
  invokeGeneratedBytesSync,
  invokeGeneratedFieldsSync,
  resolveGeneratedBatchSync,
  resolveGeneratedBytesSync,
  resolveGeneratedFieldsSync,
  resolveSyncBinding,
  type InternalEngineClient,
} from './global-state.js';
import type { FrameSchemaNative } from './live-schema.js';
import type { FrameCodec, FrameEngine, InvokeOptions } from './public.js';
import { traceWire } from './debug.js';

const pending = new WeakMap<object, () => void>();

export function flushFrameCalls(native: object) {
  pending.get(native)?.();
}

type Item = {
  command: string;
  codec: FrameCodec<unknown, unknown>;
  args: unknown;
  frame?: ArrayBuffer;
  single: (args: unknown) => unknown;
};

export function withFrameAutoBatch(
  engine: FrameEngine & InternalEngineClient,
  native: FrameSchemaNative,
  registry: Map<string, FrameCodec<unknown, unknown>>,
  requireActive: () => void,
  payloadLimit?: number,
): FrameEngine {
  const typed = native.invokeTypedBatchSettledById?.bind(native);
  const binary = native.invokeFrameBatch?.bind(native);
  if (!typed && !binary) return engine;
  const eligible = new Map<string, FrameCodec<unknown, unknown>>();
  for (const [command, codec] of registry) {
    if (codec.execution !== 'sync' || codec.syncByteField !== undefined || command.startsWith('__'))
      continue;
    if (typed && !((native.getCodecCapabilities?.(codec.commandId) ?? 0) & CODEC_TYPED)) continue;
    eligible.set(command, codec);
  }
  if (!eligible.size) return engine;
  const auto = createAutoBatch<Item>(
    (item) => {
      pending.delete(native);
      requireActive();
      if (!item.frame) return item.single(item.args);
      traceWire('request', item.command, item.frame);
      return decode(item, native.invokeFrame(item.frame));
    },
    (items) => {
      pending.delete(native);
      requireActive();
      if (typed)
        return typed(
          items.map((item) => item.codec.commandId),
          items.map((item) => item.args),
        );
      return binary!(
        items.map((item) => {
          traceWire('request', item.command, item.frame!);
          return item.frame!;
        }),
      );
    },
    (value, item) => {
      if (item.frame && ArrayBuffer.isView(value)) return decode(item, value);
      if (typed && value && typeof value === 'object' && 'ok' in value) {
        if (value.ok === true && 'result' in value) return value.result;
        if (value.ok === false && 'error' in value && value.error instanceof Error)
          throw value.error;
      }
      throw new UnikitCommandError('invoke.malformed', 'Invalid settled Frame response');
    },
  );
  function decode(item: Item, frame: ArrayBuffer | ArrayBufferView) {
    traceWire('response', item.command, frame);
    const result = tier2Outcome(item.codec, frame, item.command);
    if (!result.ok) throw result.error;
    return result.value;
  }
  function dispatch<T>(
    command: string,
    args: unknown,
    options: InvokeOptions | undefined,
    single: (args: unknown) => unknown,
    id?: number,
  ): Promise<T> {
    try {
      const previous = pending.get(native);
      if (previous && previous !== auto.flush) previous();
      const codec = eligible.get(command);
      if (
        codec &&
        (id === undefined || id === codec.commandId) &&
        !options?.signal &&
        options?.timeoutMs === undefined
      ) {
        const snapshot = snapshotSmallInput(args);
        if (snapshot !== individual) {
          const item: Item = { command, args: snapshot, codec, single };
          if (!typed) {
            const frame = codec.encode(snapshot);
            const error = payloadTooLargeError(frame.byteLength, payloadLimit);
            if (error) throw error;
            if (frame.byteLength < 2 || frame.byteLength > 256) {
              auto.flush();
              requireActive();
              traceWire('request', command, frame);
              return Promise.resolve(decode(item, native.invokeFrame(frame)) as T);
            }
            item.frame = frame;
          }
          pending.set(native, auto.flush);
          return auto.enqueue(item) as Promise<T>;
        }
      }
      auto.flush();
      return Promise.resolve(single(args) as T);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
  const wrapped: FrameEngine & InternalEngineClient = {
    ...engine,
    invoke<T>(command: string, args?: unknown, options?: InvokeOptions) {
      return dispatch<T>(command, args, options, (value) => engine.invoke(command, value, options));
    },
    invokeById<T>(id: number, command: string, args?: unknown, options?: InvokeOptions) {
      return dispatch<T>(
        command,
        args,
        options,
        (value) => engine.invokeById(id, command, value, options),
        id,
      );
    },
    invokeBatch(entries) {
      flushFrameCalls(native);
      return engine.invokeBatch(entries);
    },
    [resolveGeneratedFieldsSync](id, command, count) {
      const route = engine[resolveGeneratedFieldsSync]?.(id, command, count);
      if (!route) return undefined;
      return (input, a, b, c) =>
        dispatch(command, input, undefined, (value) => route(value, a, b, c), id);
    },
  };
  delete wrapped[invokeByIdSync];
  delete wrapped[invokeGeneratedFieldsSync];
  delete wrapped[invokeGeneratedBytesSync];
  function barrier<A extends unknown[], R>(route: (...args: A) => R) {
    return (...args: A) => {
      flushFrameCalls(native);
      return route(...args);
    };
  }
  wrapped[resolveGeneratedBytesSync] = (id, command) => {
    const route = engine[resolveGeneratedBytesSync]?.(id, command);
    return route && barrier(route);
  };
  wrapped[resolveGeneratedBatchSync] = (command) => {
    const route = engine[resolveGeneratedBatchSync]?.(command);
    return route && barrier(route);
  };
  const sync = engine[resolveSyncBinding];
  if (sync) wrapped[resolveSyncBinding] = (command) => barrier(sync(command));
  return wrapped;
}
