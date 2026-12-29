import { UnikitCommandError } from '../types/index.js';
import type { NodeBootstrapOptions, NodeProcessTransport } from './node-core.js';
import { createNodeLoopTransport } from './node-loop.js';

export async function verifyNodeContract(
  spawned: NodeProcessTransport,
  options: NodeBootstrapOptions,
) {
  const expected = options.contractHash;
  if (expected === undefined || options.contractVerification === 'off') return;
  const actual = await awaitNodeReadiness(
    () => spawned.getContractHash(),
    spawned,
    options,
    '__unikit_contract',
    'contract.unenforceable',
  );
  if (actual === expected) return;
  const mismatch = `contract hash mismatch: native="${actual.slice(0, 16)}…" vs expected="${expected.slice(0, 16)}…"`;
  if (options.contractVerification === 'warn') {
    console.warn(
      `[unikit] ${mismatch} — continuing in degraded mode (contractVerification: 'warn'); regenerate the client or rebuild the Rust host`,
    );
    return;
  }
  throw new UnikitCommandError(
    'contract.mismatch',
    `${mismatch} — generated client and native binary are out of sync; regenerate the TypeScript and native codecs, rebuild the Rust archive, then rebuild the native app`,
  );
}

export function createNodePersistentTransport(
  command: string,
  options: NodeBootstrapOptions,
): NodeProcessTransport {
  const loop = createNodeLoopTransport({
    command,
    args: options.args ?? ['serve'],
    spawnOptions: options.spawnOptions,
    mixed:
      options.contractVerification !== 'off' && options.frameCodecs && options.frameInputs
        ? options
        : undefined,
  });
  return Object.assign(loop, {
    async getContractHash() {
      const hash = await loop.invoke('__unikit_contract');
      if (typeof hash !== 'string' || !hash)
        throw new UnikitCommandError(
          'contract.unenforceable',
          'Persistent Node runtime returned an invalid contract hash',
        );
      return hash;
    },
  });
}

export async function awaitNodeReadiness<T>(
  operation: () => T | Promise<T>,
  transport: NodeProcessTransport,
  options: NodeBootstrapOptions,
  endpoint: string,
  code: 'contract.unenforceable' | 'event.unavailable',
): Promise<T> {
  const timeoutMs = options.readinessTimeoutMs ?? 5_000;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0)
    throw new UnikitCommandError(
      'command.invalid_args',
      'readinessTimeoutMs must be a positive finite number',
    );
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(
            new UnikitCommandError(
              code,
              `Node runtime ${endpoint} probe timed out after ${timeoutMs}ms; rebuild a compatible Unikit serve host or adjust readinessTimeoutMs.`,
            ),
          );
          transport.dispose();
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function negotiateNodeRuntime(
  transport: NodeProcessTransport,
  options: NodeBootstrapOptions,
): Promise<NodeProcessTransport['invokeBatch']> {
  try {
    const capabilities = (await awaitNodeReadiness(
      () => transport.invoke('__unikit_capabilities'),
      transport,
      options,
      '__unikit_capabilities',
      'event.unavailable',
    )) as { events?: unknown; batch?: unknown };
    if (capabilities?.events !== 'polling' && capabilities?.events !== 'push')
      throw new Error('runtime did not advertise event delivery');
    if (capabilities.batch !== 'invoke-v1') return undefined;
    return async (entries) => {
      if (!entries.length) return [];
      if (entries.some(({ command }) => command.startsWith('__')))
        return Promise.all(entries.map(({ command, args }) => transport.invoke(command, args)));
      const requests = entries.map(({ command, args = {} }) => ({ command, args }));
      return (await transport.invoke('__unikit_batch', requests)) as unknown[];
    };
  } catch (error) {
    if (error instanceof UnikitCommandError && error.code === 'event.unavailable') throw error;
    throw new UnikitCommandError(
      'event.unavailable',
      'Persistent Node events require a Unikit serve runtime with __unikit_capabilities and __drainEvents; rebuild the Rust host with the current scaffold.',
      false,
      error,
    );
  }
}
