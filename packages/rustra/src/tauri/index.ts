/**
 * @unikit-bridge/tauri — Tauri 2용 unikit 엔진 어댑터
 *
 * Tauri 애플리케이션에서 unikit 명령을 실행할 수 있는 EngineClient 구현체를 제공합니다.
 * Rust 측의 `unikit_dispatch` Tauri 커맨드를 통해 모든 unikit 명령을 라우팅합니다.
 *
 * ## 설정
 *
 * Rust 측에서 `tauri` feature를 활성화하고 `unikit_bridge::tauri_support::register`로
 * 패키지를 등록해야 합니다.
 *
 * @example
 * ```ts
 * import { createTauriEngine } from '@unikit-bridge/tauri';
 * import { addNumbers } from './generated/commands.js';
 *
 * const engine = createTauriEngine({
 *   invoke: window.__TAURI__.core.invoke,
 * });
 *
 * const result = await addNumbers(engine, { a: 20, b: 22 }); // { value: 42 }
 * ```
 */

export type {
  EngineClient,
  EngineSupports,
  UnikitError,
  FrameCodec,
  FrameNative,
  InvokeOptions,
} from '../types/index.js';
export {
  UnikitCommandError,
  configure,
  configureLazy,
  ensureConfigured,
  invoke,
  createFrameEngine,
} from '../types/index.js';

import {
  configureLazy,
  createJsonEngine,
  disposedBootstrapError,
  ensureConfigured,
  normalizeUnikitError,
  UnikitErrorCode,
  UnikitCommandError,
  type BatchEntry,
  type BootstrapState,
  type EngineClientWithBatch,
  type EngineSupports,
} from '../types/index.js';
import { createTauriContractVerifier } from './tauri-contract.js';
import { createAutoBatch, individual, snapshotSmallInput } from '../types/auto-batch.js';

/**
 * Tauri의 IPC invoke 함수 타입입니다.
 *
 * `window.__TAURI__.core.invoke`를 직접 전달하면 됩니다.
 *
 * @example
 * ```ts
 * const invoke: TauriInvoke = window.__TAURI__.core.invoke;
 * ```
 */
// T | unknown ≡ unknown 동치지만 api-surface 스냅샷 계약이라 원형을 유지한다.
// eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents -- 스냅샷 고정(재생성 태스크가 인수할 때 정리)
export type TauriInvoke = (command: string, args?: unknown) => Promise<unknown> | unknown;

/**
 * Tauri `event.listen` 함수 시그니처.
 *
 * handler 의 `payload` 는 `unknown` 이다(R03): 실제 WebView 경계(tauri 가
 * `emit_str` JSON 을 `payload: {}` 로 인라인 평가)에선 이미 해석된 값이 오고,
 * 문자열도 이미 해석된 도메인 값이다. 직렬화된 JSON 문자열을 주는 레거시
 * 주입 transport는 `payloadEncoding: 'serialized-json'`을 명시한다.
 */
export type TauriListen = (
  event: string,
  handler: (event: { payload: unknown }) => void,
) => Promise<() => void>;

type TauriGlobal = {
  __TAURI__?: {
    core?: { invoke?: TauriInvoke };
    event?: { listen?: TauriListen };
  };
};

function tauriGlobal(): TauriGlobal {
  return globalThis as TauriGlobal;
}

function requireTauriInvoke(): TauriInvoke {
  const core = tauriGlobal().__TAURI__?.core;
  if (typeof core?.invoke !== 'function') {
    throw new UnikitCommandError(
      UnikitErrorCode.TransportUnavailable,
      'Tauri IPC was not found. Enable app.withGlobalTauri, or pass { invoke } to createTauriEngine().',
    );
  }
  return core.invoke.bind(core);
}

export type TauriEngineOptions = {
  /** Omit when Tauri `app.withGlobalTauri` is enabled. */
  invoke?: TauriInvoke;
  /** Generated expected contract hash. Omission preserves unverified manual transports. */
  contractHash?: string;
  /** Defaults to strict when contractHash is supplied; warn/off are explicit compatibility modes. */
  contractVerification?: 'strict' | 'warn' | 'off';
};

/**
 * Tauri JSON 엔진의 기술적 지표(A02) — compatibility-matrix.md 의 Tauri 열 셀을
 * 그대로 옮긴 것: in-flight 취소는 얕은 취소, 배치는 per-entry 폴백(와이어
 * 배치는 E2 트랙의 단일 IPC 횡단 최적화 — 셀 표기 계열은 per-entry), 이벤트는
 * Rust `app.emit` 푸시, 엔진 인스턴스에는 채널 생성 메서드가 없음, timeoutMs 레이스 있음.
 */
export const TAURI_ENGINE_SUPPORTS: EngineSupports = {
  cancellation: 'shallow',
  batch: 'per-entry',
  events: 'push',
  channels: false,
  timeoutPreemption: true,
};

/**
 * Tauri IPC로 EngineClient를 생성합니다.
 *
 * 내부적으로 모든 unikit 명령을 `unikit_dispatch` Tauri 커맨드로 라우팅합니다.
 * `{ command, args }` 형태로 래핑하여 전송합니다.
 *
 * @param options.invoke - Tauri IPC invoke 함수
 * @returns EngineClient 인터페이스를 충족하는 엔진
 *
 * @example
 * ```ts
 * const engine = createTauriEngine({
 *   invoke: window.__TAURI__.core.invoke,
 * });
 * ```
 */
export function createTauriEngine(options: TauriEngineOptions = {}) {
  return createTauriEngineDetails(options).engine;
}

function createTauriEngineDetails(options: TauriEngineOptions) {
  const tauriInvoke = options.invoke ?? requireTauriInvoke();
  const ready = createTauriContractVerifier(tauriInvoke, options);
  const verifyBeforeInvoke =
    options.contractHash !== undefined && options.contractVerification !== 'off';
  const single = ({ command, args }: BatchEntry) =>
    tauriInvoke('unikit_dispatch', { command, args });
  const batch = async (entries: BatchEntry[]): Promise<unknown[]> => {
    const responses = await tauriInvoke('unikit_dispatch_batch', {
      requests: entries.map(({ command, args = {} }) => ({ command, args })),
    });
    if (!Array.isArray(responses)) {
      throw new UnikitCommandError(
        UnikitErrorCode.InvokeMalformed,
        'Invalid Tauri batch response: expected an array of response envelopes',
      );
    }
    return responses as unknown[];
  };
  const unwrap = (value: unknown, entry: BatchEntry | undefined, index: number) => {
    const response = value as { ok?: unknown; result?: unknown; error?: unknown };
    if (
      typeof response !== 'object' ||
      response === null ||
      typeof response.ok !== 'boolean' ||
      !Object.prototype.hasOwnProperty.call(response, response.ok ? 'result' : 'error')
    ) {
      throw new UnikitCommandError(
        UnikitErrorCode.InvokeMalformed,
        `Invalid Tauri batch response envelope at entry ${index}`,
      );
    }
    if (response.ok) return response.result;
    throw normalizeUnikitError(
      response.error ?? {
        code: 'invoke.failed',
        message: `batch entry ${entry?.command ?? index} failed without an error payload`,
      },
    );
  };
  const auto =
    verifyBeforeInvoke && options.contractVerification !== 'warn'
      ? createAutoBatch(single, batch, unwrap)
      : undefined;
  const engine = createJsonEngine(
    {
      invoke(command, args, options) {
        const snapshot =
          auto && !options?.signal && options?.timeoutMs === undefined && !command.startsWith('__')
            ? snapshotSmallInput(args)
            : individual;
        const dispatch = (supportsBatch: boolean) => {
          if (auto && supportsBatch && snapshot !== individual)
            return auto.enqueue({ command, args: snapshot });
          auto?.flush();
          return single({ command, args });
        };
        return verifyBeforeInvoke ? ready().then(dispatch) : dispatch(false);
      },
      async invokeBatch(entries) {
        if (verifyBeforeInvoke) await ready();
        auto?.flush();
        const responses = await batch(entries);
        return responses.map((value, i) => unwrap(value, entries[i], i));
      },
    },
    (args) => (args === undefined ? {} : args),
    { ...TAURI_ENGINE_SUPPORTS },
  );
  return { engine, ready };
}

export type TauriBootstrap = {
  /**
   * bootstrap 수명 상태(A05) — 공용 `BootstrapState`(@unikit-bridge/types).
   * dispose 는 멱등이고 dispose 후 ready 는 loud-fail 한다.
   */
  readonly state: BootstrapState;
  /** Resolves after the lazily discovered Tauri engine is ready. */
  ready(): Promise<EngineClientWithBatch>;
  /** (A05) dispose-once — 두 번째 호출은 no-op. */
  dispose(): void;
};

/**
 * Registers lazy global-Tauri setup for generated platform entrypoints.
 *
 * 핫스왑 계약(Task A1) — Tauri 어댑터는 reload 표면이 없다. 엔진은 Tauri IPC
 * (unikit_dispatch) 위의 상태 없는 래퍼라 재초기화할 엔진 상태가 없고, 러스트
 * 측 바이너리 교체는 Tauri 호스트 프로세스의 책임이다(재빌드 후 앱 재시작 또는
 * A2 unikit_ffi_hot_reload 주입). dev 루프의 onReload 훅을 Tauri 호스트가 받으면
 * 앱 재시작 안내를 노출하는 것이 정직한 동작이다.
 */
export function createTauriBootstrap(options: TauriEngineOptions = {}): TauriBootstrap {
  let state: 'initializing' | 'ready' | 'disposed' = 'initializing';
  const bootstrap = async () => {
    const invoke = options.invoke ?? requireTauriInvoke();
    const configured = createTauriEngineDetails({
      ...options,
      invoke: (command, args) => {
        if (state === 'disposed') throw disposedBootstrapError('Tauri');
        requireOwnership();
        return invoke(command, args);
      },
    });
    await configured.ready();
    return configured.engine;
  };
  const registration = configureLazy(bootstrap, { ownerId: 'Tauri bootstrap' });
  const requireOwnership = () => {
    if (!registration.isCurrent()) {
      throw new UnikitCommandError(
        UnikitErrorCode.RegistryFrozen,
        'Tauri bootstrap registration was replaced by another engine',
      );
    }
  };
  const dispose = () => {
    if (state === 'disposed') return; // dispose-once 멱등 — 두 번째는 no-op
    state = 'disposed';
    registration();
  };
  return {
    get state() {
      return state;
    },
    ready: () => {
      if (state === 'disposed') return Promise.reject(disposedBootstrapError('Tauri'));
      try {
        requireOwnership();
      } catch (error) {
        // 거절 사유는 항상 Error 계열로 고정한다(non-Error 투기 방지).
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
      return (ensureConfigured() as Promise<EngineClientWithBatch>)
        .then((engine) => {
          if (state === 'disposed') throw disposedBootstrapError('Tauri');
          requireOwnership();
          state = 'ready';
          return engine;
        })
        .catch((error: unknown) => {
          if (state === 'disposed') throw disposedBootstrapError('Tauri');
          requireOwnership();
          throw error;
        });
    },
    dispose,
  };
}

export {
  unikitEventChannel,
  subscribeEvent,
  subscribeHotSwap,
  subscribeTauriEvent,
  type HotSwapEvent,
  type TauriEventOptions,
} from './tauri-events.js';
export { disposedBootstrapError, type BootstrapState } from '../types/index.js';
export {
  createChannel,
  createChannelBytes,
  unikitChannelEventChannel,
  unikitChannelBytesEventChannel,
  type UnikitTauriChannel,
  type UnikitTauriBytesChannel,
  type TauriChannelIo,
  type TauriIpcChannel,
} from './tauri-channels.js';
