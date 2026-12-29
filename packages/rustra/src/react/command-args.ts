export type MappedCommand<I, O> = ((...args: never[]) => Promise<O>) & {
  toArgs: (input: I) => unknown;
};

export function commandArgs(command: (...args: never[]) => unknown, input: unknown): unknown {
  const { toArgs } = command as { toArgs?: (input: unknown) => unknown };
  return toArgs ? toArgs(input) : input;
}
