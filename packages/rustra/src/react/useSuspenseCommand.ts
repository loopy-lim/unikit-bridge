import type { InvokeOptions } from '../types/index.js';
import { resolveCommandId } from '../types/index.js';
import { commandArgs, type MappedCommand } from './command-args.js';
import { useUnikitEngine } from './context.js';
import type { CommandFn, VoidCommandFn } from './useCommand.js';
import { inputKey } from './input-key.js';
import { resolveSuspenseEntry } from './suspense-cache.js';

export {
  resolveSuspenseEntry,
  invalidateCommands,
  configureSuspenseCache,
} from './suspense-cache.js';
export type { SuspenseEntry, SuspenseCacheOptions } from './suspense-cache.js';

/**
 * Suspends until an engine-scoped command result is ready. Inputs are structurally
 * keyed; options apply only to the first invocation of a cached key. Rejected
 * results reach the nearest error boundary until invalidation or expiry.
 */
export function useSuspenseCommand<I, O>(
  commandFn: MappedCommand<I, O>,
  input?: I,
  options?: InvokeOptions,
): O;
export function useSuspenseCommand<I, O>(
  commandFn: CommandFn<I, O> | VoidCommandFn<O>,
  input?: I,
  options?: InvokeOptions,
): O;
export function useSuspenseCommand<I, O>(
  commandFn: CommandFn<I, O> | VoidCommandFn<O> | MappedCommand<I, O>,
  input?: I,
  options?: InvokeOptions,
): O {
  const engine = useUnikitEngine();
  const commandName = resolveCommandId(commandFn);
  const args = commandArgs(commandFn, input);
  const entry = resolveSuspenseEntry<O>(
    JSON.stringify([commandName, inputKey(args)]),
    commandName,
    () => engine.invoke<O>(commandName, args, options),
    engine,
  );
  // React suspense 프로토콜 — pending 프라미스를 throw 하는 것이 계약 자체다.
  // eslint-disable-next-line @typescript-eslint/only-throw-error
  if (entry.status === 'pending') throw entry.promise;
  if (entry.status === 'rejected') throw entry.error;
  return entry.value as O;
}
