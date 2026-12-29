import { normalizeUnikitError, UnikitCommandError } from './errors.js';

export const individual = Symbol('individual');

function smallScalar(value: unknown) {
  return (
    value == null ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    (typeof value === 'string' && value.length <= 256 && !/[\ud800-\udfff]/.test(value))
  );
}

export function snapshotSmallInput(input: unknown) {
  if (smallScalar(input)) return input;
  if (!input || typeof input !== 'object') return individual;
  const array = Array.isArray(input);
  if (Object.getPrototypeOf(input) !== (array ? Array.prototype : Object.prototype))
    return individual;
  if (array && input.length > 12) return individual;
  const keys = Object.getOwnPropertyNames(input);
  if (array) {
    if (keys.length !== input.length + 1) return individual;
    keys.pop();
  }
  if (keys.length > 12 || 'toJSON' in input || '__TAURI_TO_IPC_KEY__' in input) return individual;
  const copy: Record<string, unknown> = {};
  const values: unknown[] = [];
  for (const key of keys) {
    const property = Object.getOwnPropertyDescriptor(input, key);
    if (!property?.enumerable || !('value' in property) || !smallScalar(key) || key === '__proto__')
      return individual;
    const value: unknown = Reflect.get(input, key);
    if (!smallScalar(value)) return individual;
    if (array) {
      if (key !== String(values.length)) return individual;
      values.push(value);
    } else copy[key] = value;
  }
  return array ? values : copy;
}

type Waiting<T> = {
  item: T;
  resolve(value: unknown): void;
  reject(error: Error): void;
};

export function createAutoBatch<T>(
  single: (item: T) => unknown,
  batch: (items: T[]) => unknown,
  unwrap: (value: unknown, item: T, index: number) => unknown,
) {
  let queue: Waiting<T>[] = [];
  function flush() {
    if (!queue.length) return;
    const calls = queue;
    queue = [];
    const fail = (error: unknown) => {
      const cause = error instanceof Error ? error : normalizeUnikitError(error);
      for (const call of calls) call.reject(cause);
    };
    try {
      if (calls.length === 1) {
        const call = calls[0]!;
        call.resolve(single(call.item));
        return;
      }
      const result = batch(calls.map((call) => call.item));
      void Promise.resolve(result).then((values: unknown) => {
        if (!Array.isArray(values) || values.length !== calls.length) {
          fail(
            new UnikitCommandError('invoke.malformed', 'Invalid automatic batch response count'),
          );
          return;
        }
        for (const [i, call] of calls.entries()) {
          try {
            call.resolve(unwrap(values[i], call.item, i));
          } catch (error) {
            call.reject(error instanceof Error ? error : new Error(String(error)));
          }
        }
      }, fail);
    } catch (error) {
      fail(error);
    }
  }
  return {
    flush,
    enqueue(item: T) {
      return new Promise<unknown>((resolve, reject) => {
        queue.push({ item, resolve, reject });
        if (queue.length === 1) void Promise.resolve().then(flush);
        if (queue.length === 64) flush();
      });
    },
  };
}
