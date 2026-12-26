import { invokeWithTimeout } from './cancel.js';
import { UnikitCommandError, TimeoutError, UnikitErrorCode } from './errors.js';
import { ensureConfigured, isLazyConfigured } from './global-config.js';
import { type GeneratedBatchRoute, resolveGeneratedBatchSync, runtime } from './global-state.js';
import type { BatchEntry } from './public.js';

export function createGeneratedBatch<Input, Output>(
  command: string,
  normalize?: (value: Output) => Output,
) {
  let generation = -1;
  let route: GeneratedBatchRoute | undefined;
  function batch(inputs: readonly Input[]): Promise<Output[]> {
    if (inputs.length === 0) return Promise.resolve([]);
    try {
      if (generation === runtime.engineGeneration && route)
        return Promise.resolve(route(inputs) as Output[]);
      const engine = runtime.engine;
      if (!engine && isLazyConfigured()) {
        const snapshot = inputs.slice();
        return ensureConfigured().then(() => batch(snapshot));
      }
      if (generation !== runtime.engineGeneration) {
        const current = runtime.engineGeneration;
        route = engine?.[resolveGeneratedBatchSync]?.(command);
        generation = current;
        if (route) return Promise.resolve(route(inputs) as Output[]);
      }
      if (engine && !engine.invokeBatch) {
        return Promise.all(
          Array.from(inputs).map((args) => invokeWithTimeout<Output>(engine, command, args)),
        );
      }
      return invokeBatch<Output>(inputs.map((args) => ({ command, args })));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
  return normalize
    ? (inputs: readonly Input[]) => batch(inputs).then((values) => values.map(normalize))
    : batch;
}

export function invokeBatch<T>(entries: BatchEntry[]): Promise<T[]> {
  const engine = runtime.engine;
  if (!engine) {
    if (isLazyConfigured()) return ensureConfigured().then(() => invokeBatch<T>(entries));
    return Promise.reject(
      new UnikitCommandError(
        UnikitErrorCode.TransportUnavailable,
        'Unikit not configured. Call configure(engine) first.',
      ),
    );
  }
  if (!engine.invokeBatch)
    return Promise.reject(new Error('Configured engine does not support invokeBatch.'));
  const timeout = entries.reduce<number | undefined>((min, entry) => {
    const ms = entry.options?.timeoutMs;
    if (ms === undefined) return min;
    if (min === undefined || ms < min) return ms;
    return min;
  }, undefined);
  if (timeout === undefined) {
    try {
      return Promise.resolve(engine.invokeBatch<T>(entries));
    } catch (error) {
      // 거절 사유는 항상 Error 계열로 고정한다(non-Error 투기 방지).
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
  const stripped = entries.map((entry) =>
    entry.options?.timeoutMs === undefined
      ? entry
      : { ...entry, options: { ...entry.options, timeoutMs: undefined } },
  );
  let promise: Promise<T[]>;
  try {
    promise = Promise.resolve(engine.invokeBatch<T>(stripped));
  } catch (error) {
    // 거절 사유는 항상 Error 계열로 고정한다(non-Error 투기 방지).
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
  void promise.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new TimeoutError(`invokeBatch(${entries.length} entries) timed out after ${timeout}ms`),
          ),
        timeout,
      );
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
