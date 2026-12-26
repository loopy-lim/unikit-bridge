/**
 * Codegen import contract — generated clients import these helpers by name
 * (see rustra codegen). They are public in name only; signatures follow the
 * generated calling convention and may change with codegen versions.
 */
import {
  invokeGeneratedFieldsSync,
  resolveGeneratedFieldsSync,
  runtime,
  type GeneratedCommand,
  type GeneratedFieldsRoute,
} from './global-state.js';
import { ensureConfigured, isLazyConfigured, invokeGenerated } from './global-config.js';
import { createGeneratedBatch } from './global-batch.js';
import { UnikitCommandError, UnikitErrorCode } from './errors.js';
import type { InvokeOptions } from './public.js';

function invokeRoute<T>(
  route: GeneratedFieldsRoute,
  args: unknown,
  first: unknown,
  second?: unknown,
  third?: unknown,
): Promise<T> {
  try {
    return Promise.resolve(route(args, first, second, third) as T);
  } catch (error) {
    // 거절 사유는 항상 Error 계열로 고정한다(non-Error 투기 방지).
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

function invokeFields<T>(
  commandId: number,
  command: string,
  args: unknown,
  count: 1 | 2 | 3,
  options: InvokeOptions | undefined,
  first: unknown,
  second?: unknown,
  third?: unknown,
): Promise<T> {
  const engine = runtime.engine;
  if (!engine) {
    if (isLazyConfigured())
      return ensureConfigured().then(() =>
        invokeFields<T>(commandId, command, args, count, options, first, second, third),
      );
    return Promise.reject(
      new UnikitCommandError(
        UnikitErrorCode.TransportUnavailable,
        'Unikit not configured. Call configure(engine) first.',
      ),
    );
  }
  if (options === undefined) {
    let route = runtime.generatedFieldsRoutes[commandId];
    if (route === undefined) {
      const invoke = engine[resolveGeneratedFieldsSync]?.(commandId, command, count);
      route = invoke ? { command, fieldCount: count, invoke } : null;
      runtime.generatedFieldsRoutes[commandId] = route;
    }
    if (route && route.command === command && route.fieldCount === count)
      return invokeRoute<T>(route.invoke, args, first, second, third);
    const syncInvoke = engine[invokeGeneratedFieldsSync];
    if (syncInvoke) {
      try {
        return Promise.resolve(
          syncInvoke<T>(commandId, command, args, count, first, second, third),
        );
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
    }
  }
  return invokeGenerated<T>(commandId, command, args, options);
}

/** @internal — codegen import contract; see note atop global-fields.ts. */
export function invokeGeneratedFields1<T>(
  commandId: number,
  command: string,
  args: unknown,
  field0: unknown,
  options?: InvokeOptions,
): Promise<T> {
  return invokeFields(commandId, command, args, 1, options, field0);
}
/** @internal — codegen import contract; see note atop global-fields.ts. */
export function invokeGeneratedFields2<T>(
  commandId: number,
  command: string,
  args: unknown,
  field0: unknown,
  field1: unknown,
  options?: InvokeOptions,
): Promise<T> {
  return invokeFields(commandId, command, args, 2, options, field0, field1);
}
/** @internal — codegen import contract; see note atop global-fields.ts. */
export function invokeGeneratedFields3<T>(
  commandId: number,
  command: string,
  args: unknown,
  field0: unknown,
  field1: unknown,
  field2: unknown,
  options?: InvokeOptions,
): Promise<T> {
  return invokeFields(commandId, command, args, 3, options, field0, field1, field2);
}

/** @internal — codegen import contract; see note atop global-fields.ts. */
export function createGeneratedFields1<TInput extends object, TOutput>(
  commandId: number,
  command: string,
  field0Key: keyof TInput,
  functionName = command,
): GeneratedCommand<TInput, TOutput> {
  let routeGeneration = -1;
  let route: GeneratedFieldsRoute | null = null;
  const generated = ((input: TInput, options?: InvokeOptions): Promise<TOutput> => {
    const field0 = input[field0Key];
    if (!runtime.engine || options !== undefined)
      return invokeGeneratedFields1<TOutput>(commandId, command, input, field0, options);
    if (routeGeneration !== runtime.engineGeneration) {
      route = runtime.engine[resolveGeneratedFieldsSync]?.(commandId, command, 1) ?? null;
      routeGeneration = runtime.engineGeneration;
    }
    if (route) return invokeRoute<TOutput>(route, input, field0);
    return invokeGeneratedFields1<TOutput>(commandId, command, input, field0);
  }) as GeneratedCommand<TInput, TOutput>;
  Object.defineProperty(generated, 'name', { configurable: true, value: functionName });
  generated.commandId = command;
  generated.batch = createGeneratedBatch(command);
  return generated;
}

/** @internal — codegen import contract; see note atop global-fields.ts. */
export function createGeneratedFields2<TInput extends object, TOutput>(
  commandId: number,
  command: string,
  field0Key: keyof TInput,
  field1Key: keyof TInput,
  functionName = command,
): GeneratedCommand<TInput, TOutput> {
  let routeGeneration = -1;
  let route: GeneratedFieldsRoute | null = null;
  const generated = ((input: TInput, options?: InvokeOptions): Promise<TOutput> => {
    const field0 = input[field0Key];
    const field1 = input[field1Key];
    if (!runtime.engine || options !== undefined)
      return invokeGeneratedFields2<TOutput>(commandId, command, input, field0, field1, options);
    if (routeGeneration !== runtime.engineGeneration) {
      route = runtime.engine[resolveGeneratedFieldsSync]?.(commandId, command, 2) ?? null;
      routeGeneration = runtime.engineGeneration;
    }
    if (route) return invokeRoute<TOutput>(route, input, field0, field1);
    return invokeGeneratedFields2<TOutput>(commandId, command, input, field0, field1);
  }) as GeneratedCommand<TInput, TOutput>;
  Object.defineProperty(generated, 'name', { configurable: true, value: functionName });
  generated.commandId = command;
  generated.batch = createGeneratedBatch(command);
  return generated;
}
