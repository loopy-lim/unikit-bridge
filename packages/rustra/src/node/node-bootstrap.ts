import { existsSync, statSync } from 'node:fs';
import { devSession } from '../dev-session.js';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  configure,
  configureLazy,
  disposedBootstrapError,
  ensureConfigured,
  UnikitCommandError,
  UnikitErrorCode,
  type BootstrapState,
  type EngineClientWithBatch,
} from '../types/index.js';
import {
  createNodeEngine,
  createNodeProcessTransport,
  type NodeBootstrap,
  type NodeBootstrapOptions,
  type NodeProcessTransport,
} from './node-core.js';
import { subscribeEvent } from './node-events.js';
import {
  verifyNodeContract,
  createNodePersistentTransport,
  negotiateNodeRuntime,
} from './node-persistent.js';

/** 계약 검증 기각 코드(감사 A1) — 다른 코드의 실패는 후보 폴백 없이 즉시 전파. */
const CONTRACT_REJECTION_CODES = ['contract.mismatch', 'contract.unenforceable'];

function isContractRejection(error: unknown): error is UnikitCommandError {
  return error instanceof UnikitCommandError && CONTRACT_REJECTION_CODES.includes(error.code);
}

function noNodeRuntimeError(options: NodeBootstrapOptions = {}): UnikitCommandError {
  const checked = runtimeSearchPaths(options);
  return new UnikitCommandError(
    UnikitErrorCode.TransportUnavailable,
    'No Unikit Node runtime was found. Build the inferred Cargo binary, or set ' +
      `UNIKIT_NODE_BINARY to its absolute path. Working directory: ${runtimeDirectory(options)}. ` +
      `Checked: ${checked.length ? checked.join('; ') : 'no commandCandidates or binaryName configured'}.`,
  );
}

function runtimeDirectory(options: NodeBootstrapOptions): string {
  const cwd = options.spawnOptions?.cwd;
  if (cwd === undefined) return resolve(process.cwd());
  return typeof cwd === 'string' ? resolve(cwd) : fileURLToPath(cwd);
}

function runtimeMtime(candidate: string): string {
  try {
    return statSync(candidate).mtime.toISOString();
  } catch {
    return 'unknown';
  }
}

/** 후보를 mtime 최신 빌드 우선으로 안정 정렬 — release 디렉터리에 오래된 산출물이
 * 남은 함정(감사 A1)에서 "방금 빌드한" 쪽을 먼저 시도한다. 부트스트랩뿐 아니라
 * 계약 검증 없이 해상하는 이벤트 구독 팩토리도 같은 후보를 잡게 하는 정렬이다. */
function orderCandidatesNewestFirst(candidates: string[]): string[] {
  return candidates
    .map((candidate, index) => ({ candidate, index, mtime: mtimeMs(candidate) }))
    .sort((left, right) => right.mtime - left.mtime || left.index - right.index)
    .map((entry) => entry.candidate);
}

function mtimeMs(candidate: string): number {
  try {
    return statSync(candidate).mtimeMs;
  } catch {
    return -1;
  }
}

/** Filesystem candidates use the same working directory as the spawned runtime. */
function runtimeSearchPaths(options: NodeBootstrapOptions): string[] {
  const directory = runtimeDirectory(options);
  const candidates = (options.commandCandidates ?? []).map((path) => resolve(directory, path));
  if (options.binaryName) {
    const executable = options.binaryName + (process.platform === 'win32' ? '.exe' : '');
    let current = directory;
    while (true) {
      candidates.push(resolve(current, 'target', 'release', executable));
      candidates.push(resolve(current, 'target', 'debug', executable));
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  return [...new Set(candidates)];
}

/** Existing candidates, newest first; explicit commands preserve PATH lookup. */
export function nodeRuntimeCandidates(options: NodeBootstrapOptions): string[] {
  const explicit = process.env.UNIKIT_NODE_BINARY ?? options.command;
  if (explicit) return [explicit];
  return orderCandidatesNewestFirst(runtimeSearchPaths(options).filter((c) => existsSync(c)));
}

export function resolveNodeRuntime(options: NodeBootstrapOptions): string {
  const first = nodeRuntimeCandidates(options)[0];
  if (first !== undefined) return first;
  throw noNodeRuntimeError(options);
}

/**
 * 계약 검증 기반 후보 선택(감사 A1) — attempt 의 mismatch/unenforceable 은 fatal 이
 * 아니라 후보 기각 사유다. 다음 후보를 시도해 첫 번째로 검증을 통과한 값을 돌려주고,
 * 전부 기각되면 마지막 계약 오류에 "시도한 전체 후보 경로+mtime" 보고를 붙여
 * 다시 던진다. 계약 외 실패는 어느 후보에서 나왔는지와 무관하게 즉시 전파.
 */
export async function selectVerifiedRuntime<T>(
  candidates: readonly string[],
  attempt: (candidate: string) => Promise<T> | T,
): Promise<{ value: T; candidate: string }> {
  const rejections: Array<{ candidate: string; reason: string }> = [];
  let lastRejection: UnikitCommandError | undefined;
  for (const candidate of candidates) {
    try {
      return { value: await attempt(candidate), candidate };
    } catch (error) {
      if (!isContractRejection(error)) throw error;
      rejections.push({ candidate, reason: error.code });
      lastRejection = error;
    }
  }
  if (!lastRejection) throw noNodeRuntimeError();
  const described = rejections
    .map(({ candidate, reason }) => `${candidate} (modified ${runtimeMtime(candidate)}): ${reason}`)
    .join('; ');
  throw new UnikitCommandError(
    lastRejection.code,
    `${lastRejection.message} Tried ${rejections.length} runtime candidate${
      rejections.length === 1 ? '' : 's'
    } (newest first): ${described}.`,
    lastRejection.retryable,
    lastRejection,
  );
}

export type { BootstrapState } from '../types/index.js';

export function createNodeBootstrap(options: NodeBootstrapOptions = {}): NodeBootstrap {
  const readState = (): BootstrapState => state;
  const dev =
    options.createTransport || options.command || process.env.UNIKIT_NODE_BINARY
      ? undefined
      : devSession(
          options.commandCandidates?.map((path) => resolve(runtimeDirectory(options), path)),
          options.contractHash,
        );

  let transport: NodeProcessTransport | undefined;
  let state: BootstrapState = 'initializing';
  const wrapUnenforceable = (error: unknown): UnikitCommandError =>
    isContractRejection(error)
      ? error
      : new UnikitCommandError(
          'contract.unenforceable',
          'Node runtime does not expose the __unikit_contract endpoint; rebuild the Rust host with the current Unikit scaffold.',
          false,
          error,
        );
  let closeResource: (() => void) | undefined;
  const subscriptions = new Set<{
    name: string;
    callback: (payload: never) => void;
    unsubscribe?: () => void;
  }>();
  let eventFailure: unknown;
  const closeEvents = () => {
    for (const entry of subscriptions) {
      entry.unsubscribe?.();
      entry.unsubscribe = undefined;
    }
  };
  const attachEvents = (spawned: NodeProcessTransport) => {
    for (const entry of subscriptions) {
      if (!entry.unsubscribe)
        entry.unsubscribe = subscribeEvent(spawned, entry.name, entry.callback);
    }
  };
  let reloadPromise: Promise<void> | undefined;
  const assertActive = () => {
    if (readState() === 'disposed') throw disposedBootstrapError('Node');
    if (!registration.isCurrent())
      throw new UnikitCommandError(
        'transport.unavailable',
        'Node bootstrap registration was replaced',
      );
  };
  const adopt = async (
    spawned: NodeProcessTransport,
    replacing = false,
  ): Promise<EngineClientWithBatch> => {
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      if (transport === spawned) closeEvents();
      spawned.dispose();
    };
    try {
      assertActive();
      if (!replacing) {
        transport = spawned;
        closeResource = close;
      }
      try {
        await verifyNodeContract(spawned, options);
      } catch (error) {
        throw wrapUnenforceable(error);
      }
      assertActive();
      const wireBatch = options.persistent
        ? await negotiateNodeRuntime(spawned, options)
        : undefined;
      assertActive();
      if (replacing) {
        closeResource?.();
        transport = spawned;
        closeResource = close;
      }
      attachEvents(spawned);
      eventFailure = undefined;
      const dispatchBatch = spawned.invokeBatch?.bind(spawned) ?? wireBatch;
      const engine = createNodeEngine({
        invokeBatch: dispatchBatch
          ? (entries) => {
              if (closed) throw disposedBootstrapError('Node');
              return dispatchBatch(entries);
            }
          : undefined,
        invoke(command, args, options) {
          if (closed) throw disposedBootstrapError('Node');
          return spawned.invoke(command, args, options);
        },
      });
      const invokeBatch = engine.invokeBatch.bind(engine);
      engine.invokeBatch = (entries) =>
        closed ? Promise.reject(disposedBootstrapError('Node')) : invokeBatch(entries);
      state = 'ready';
      return engine;
    } catch (error) {
      close();
      if (closeResource === close) {
        closeResource = undefined;
        transport = undefined;
      }
      assertActive();
      throw error;
    }
  };
  const bootstrap = async (): Promise<EngineClientWithBatch> => {
    assertActive();
    if (options.createTransport) return adopt(await options.createTransport());
    const candidates = dev?.active ? [dev.artifact] : nodeRuntimeCandidates(options);
    if (candidates.length === 0) throw noNodeRuntimeError(options);
    const { value } = await selectVerifiedRuntime(candidates, (candidate) =>
      adopt(createTransport(candidate)),
    );
    return value;
  };
  const createTransport = (candidate: string): NodeProcessTransport => {
    if (!options.persistent)
      return createNodeProcessTransport({
        command: candidate,
        args: options.args,
        spawnOptions: options.spawnOptions,
      });
    return createNodePersistentTransport(candidate, options);
  };
  const initialize = dev?.track(bootstrap) ?? bootstrap;
  let registration = configureLazy(initialize, { ownerId: 'node' });
  const ready = async (): Promise<EngineClientWithBatch> => {
    assertActive();
    const requestedRegistration = registration;
    try {
      const engine = (await ensureConfigured()) as EngineClientWithBatch;
      assertActive();
      if (requestedRegistration !== registration)
        throw new UnikitCommandError(
          'transport.unavailable',
          'Node readiness was superseded by reload; call ready() again',
        );
      state = 'ready';
      return engine;
    } catch (error) {
      if (!registration.isCurrent()) {
        closeResource?.();
        closeResource = undefined;
        transport = undefined;
      }
      throw error;
    }
  };
  const client: NodeBootstrap = {
    get state() {
      return state;
    },
    ready,
    subscribeEvent(name, callback) {
      assertActive();
      if (!options.persistent && !options.createTransport)
        throw new UnikitCommandError(
          'event.unavailable',
          'Node bootstrap events require persistent: true; one-shot invocations cannot share an event bus.',
        );
      // 캡처된 구독 실패를 Error 계열로 고정해 throw 한다(non-Error 투기 방지).
      if (eventFailure)
        throw eventFailure instanceof Error
          ? eventFailure
          : new Error(JSON.stringify(eventFailure) ?? '[unserializable rejection]');
      const entry = { name, callback, unsubscribe: undefined as (() => void) | undefined };
      subscriptions.add(entry);
      if (transport && state === 'ready') attachEvents(transport);
      else
        void ready().catch((error: unknown) => {
          eventFailure = error;
        });
      return () => {
        if (!subscriptions.delete(entry)) return;
        entry.unsubscribe?.();
      };
    },
    dispose() {
      if (state === 'disposed') return;
      state = 'disposed';
      stopWatching?.();
      registration();
      closeResource?.();
      closeResource = undefined;
      transport = undefined;
      subscriptions.clear();
    },
    reload() {
      if (readState() === 'disposed') return Promise.reject(disposedBootstrapError('Node'));
      if (reloadPromise) return reloadPromise;
      const operation = async () => {
        // Finish any initial ready/global invoke before replacing its owned resource.
        assertActive();
        if (state !== 'ready') await ready();
        await (transport as { drain?: (timeoutMs?: number) => Promise<void> } | undefined)?.drain?.(
          5_000,
        );
        assertActive();
        if (dev?.active) {
          const engine = await adopt(createTransport(dev.artifact), true);
          assertActive();
          registration = configure(engine, { ownerId: 'node' });
          return;
        }
        state = 'initializing';
        closeResource?.();
        closeResource = undefined;
        transport = undefined;
        registration = configureLazy(initialize, { ownerId: 'node' });
        await ready();
      };
      reloadPromise = operation().finally(() => {
        reloadPromise = undefined;
      });
      return reloadPromise;
    },
  };
  const stopWatching = dev?.listen(client, async () => {
    const engine = await ready();
    assertActive();
    registration = configure(engine, { ownerId: 'node' });
  });
  return client;
}
