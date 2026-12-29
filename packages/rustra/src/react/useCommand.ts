import { useState, useEffect, useCallback } from 'react';
import type { InvokeOptions } from '../types/index.js';
import { resolveCommandId } from '../types/index.js';
import { commandArgs, type MappedCommand } from './command-args.js';
import { useManualEngine, useUnikitEngine } from './context.js';
import { inputKey } from './input-key.js';
import { acquireQuery } from './suspense-cache.js';

export type CommandFn<I, O> = (input: I, options?: InvokeOptions) => Promise<O>;
export type VoidCommandFn<O> = (options?: InvokeOptions) => Promise<O>;

export interface UseCommandOptions {
  /** If false, query will not run automatically. Default: true */
  enabled?: boolean;
}

export interface UseCommandResult<O> {
  data: O | undefined;
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<O | undefined>;
}

export interface UseUnikitResult<O> extends UseCommandResult<O> {
  execute: () => Promise<O | undefined>;
}

type AsyncCommand = (...args: never[]) => Promise<unknown>;
type CommandInput<F extends AsyncCommand> =
  F extends MappedCommand<infer I, unknown>
    ? I
    : Parameters<F> extends [infer I, ...unknown[]]
      ? I
      : void;

export function useUnikit<F extends AsyncCommand>(
  commandFn: F,
  ...args: undefined extends CommandInput<F>
    ? [input?: CommandInput<F>, options?: UseCommandOptions]
    : [input: CommandInput<F>, options?: UseCommandOptions]
): UseUnikitResult<Awaited<ReturnType<F>>> {
  const result = useCommandState<Awaited<ReturnType<F>>>(commandFn, args[0], args[1], false);
  return { ...result, execute: result.refetch };
}

export function useCommand<I, O>(
  commandFn: MappedCommand<I, O>,
  input?: I,
  options?: UseCommandOptions,
): UseCommandResult<O>;
export function useCommand<I, O>(
  commandFn: CommandFn<I, O> | VoidCommandFn<O>,
  input?: I,
  options?: UseCommandOptions,
): UseCommandResult<O>;
export function useCommand<I, O>(
  commandFn: CommandFn<I, O> | VoidCommandFn<O> | MappedCommand<I, O>,
  input?: I,
  options?: UseCommandOptions,
): UseCommandResult<O> {
  return useCommandState<O>(commandFn, input, options, true);
}

function useCommandState<O>(
  commandFn: AsyncCommand,
  input: unknown,
  options: UseCommandOptions | undefined,
  legacy: boolean,
): UseCommandResult<O> {
  const engine = useUnikitEngine();
  const manual = useManualEngine();
  const commandName = resolveCommandId(commandFn);
  const query = 'query' in commandFn && commandFn.query === true;
  const enabled = (legacy || query) && options?.enabled !== false;
  const args = commandArgs(commandFn, input);
  const key = inputKey(args);
  const createState = () => ({
    scope: {
      engine,
      commandName,
      key,
      args,
      query,
      enabled,
      active: true,
      generation: 0,
      release: undefined as (() => void) | undefined,
    },
    loading: enabled,
    data: undefined as O | undefined,
    error: null as Error | null,
  });
  const [stored, setState] = useState(createState);
  const previous = stored.scope;
  const state =
    previous.engine === engine &&
    previous.commandName === commandName &&
    previous.key === key &&
    previous.query === query &&
    previous.enabled === enabled
      ? stored
      : createState();
  if (state !== stored) setState(state);
  const { scope } = state;

  const run = useCallback(
    async (refresh: boolean): Promise<O | undefined> => {
      if (!scope.active) return undefined;
      scope.release?.();
      scope.release = undefined;
      const generation = ++scope.generation;
      const update = (changes: Partial<typeof state>) => {
        if (!scope.active || scope.generation !== generation) return;
        setState((current) => (current.scope === scope ? { ...current, ...changes } : current));
      };
      update({ loading: true, error: null });
      try {
        let promise: Promise<O>;
        if (scope.query) {
          const lease = acquireQuery<O>(
            scope.engine,
            scope.commandName,
            scope.args,
            scope.key,
            refresh,
          );
          scope.release = lease.release;
          promise = lease.promise;
        } else {
          const controller = new AbortController();
          scope.release = () => controller.abort();
          const target = refresh && !legacy ? manual : scope.engine;
          promise = target.invoke<O>(scope.commandName, scope.args, {
            signal: controller.signal,
          });
        }
        const data = await promise;
        update({ data, loading: false });
        return data;
      } catch (err: unknown) {
        update({ error: err instanceof Error ? err : new Error(String(err)), loading: false });
        return undefined;
      } finally {
        if (scope.generation === generation) {
          if (scope.query) scope.release?.();
          scope.release = undefined;
        }
      }
    },
    [scope, legacy, manual],
  );
  const refetch = useCallback(() => run(true), [run]);
  useEffect(() => {
    scope.active = true;
    if (scope.enabled) void run(false);
    return () => {
      scope.active = false;
      scope.generation += 1;
      scope.release?.();
      scope.release = undefined;
    };
  }, [scope, run]);

  return { data: state.data, loading: state.loading, error: state.error, refetch };
}
