import {
  configure,
  configureLazy,
  disposedBootstrapError,
  ensureConfigured,
  UnikitCommandError,
  type BootstrapState,
  type FrameEngine,
} from '../types/index.js';
import { createBunFfiEngine } from './bun-ffi.js';
import { devSession } from '../dev-session.js';
import { loadDevImage } from './dev-image.js';
import type { BunFfiEngineOptions, BunFfiRuntime } from './bun-ffi-library.js';
import { createBunEventSubscription, type BunEventSubscription } from './bun-event-subscription.js';

export type BunBootstrap = {
  /**
   * bootstrap 수명 상태(A05) — 공용 `BootstrapState`(@unikit-bridge/types).
   * dispose 는 멱등이고 dispose 후 ready 는 loud-fail 한다.
   */
  readonly state: BootstrapState;
  ready(): Promise<FrameEngine>;
  /** Subscribe synchronously on the library selected by this bootstrap. */
  subscribeEvent(name: string, callback: (payload: never) => void): () => void;
  dispose(): void;
  /**
   * A live rustra dev session loads a unique library image. Outside that session,
   * reload resets the engine but Bun may still cache the old library bytes.
   */
  reload(): Promise<void>;
};

export function createBunBootstrap(options: BunFfiEngineOptions): BunBootstrap {
  const dev =
    options.library || process.env.UNIKIT_BUN_LIBRARY
      ? undefined
      : devSession(options.libraryCandidates, options.contractHash);
  let runtime: BunFfiRuntime | undefined;
  let state: BootstrapState = 'initializing';
  let reloadPromise: Promise<void> | undefined;
  let events: BunEventSubscription | undefined;
  let eventFailure: unknown;
  const subscriptions = new Set<{
    name: string;
    callback: (payload: never) => void;
    unsubscribe?: () => void;
  }>();
  const closeEvents = () => {
    events?.dispose();
    events = undefined;
    for (const entry of subscriptions) entry.unsubscribe = undefined;
  };
  const attachEvents = (created: BunFfiRuntime) => {
    if (subscriptions.size === 0) return;
    events ??= createBunEventSubscription({ library: created.library });
    for (const entry of subscriptions) {
      if (!entry.unsubscribe) entry.unsubscribe = events.subscribeEvent(entry.name, entry.callback);
    }
  };
  const assertActive = () => {
    if (state === 'disposed') throw disposedBootstrapError('Bun');
    if (!registration.isCurrent())
      throw new UnikitCommandError(
        'transport.unavailable',
        'Bun bootstrap registration was replaced',
      );
  };
  const bootstrap = async (): Promise<FrameEngine> => {
    assertActive();
    const created = await createBunFfiEngine(
      dev?.active ? { ...options, library: dev.artifact } : options,
    );
    try {
      assertActive();
      runtime = created;
      attachEvents(created);
      eventFailure = undefined;
      state = 'ready';
      return created.engine;
    } catch (error) {
      closeEvents();
      created.close();
      throw error;
    }
  };
  const initialize = dev?.track(bootstrap) ?? bootstrap;
  let registration = configureLazy(initialize, { ownerId: 'bun' });
  const ready = async (): Promise<FrameEngine> => {
    assertActive();
    const requestedRegistration = registration;
    try {
      const engine = (await ensureConfigured()) as FrameEngine;
      assertActive();
      if (requestedRegistration !== registration)
        throw new UnikitCommandError(
          'transport.unavailable',
          'Bun readiness was superseded by reload; call ready() again',
        );
      state = 'ready';
      return engine;
    } catch (error) {
      if (!registration.isCurrent()) {
        closeEvents();
        runtime?.close();
        runtime = undefined;
      }
      throw error;
    }
  };
  const client: BunBootstrap = {
    get state() {
      return state;
    },
    ready,
    subscribeEvent(name, callback) {
      assertActive();
      // 캡처된 구독 실패를 Error 계열로 고정해 throw 한다(non-Error 투기 방지).
      if (eventFailure)
        throw eventFailure instanceof Error
          ? eventFailure
          : new Error(JSON.stringify(eventFailure) ?? '[unserializable rejection]');
      const entry = { name, callback, unsubscribe: undefined as (() => void) | undefined };
      subscriptions.add(entry);
      if (runtime && state === 'ready') attachEvents(runtime);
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
      closeEvents();
      runtime?.close();
      runtime = undefined;
      subscriptions.clear();
    },
    reload() {
      if (state === 'disposed') return Promise.reject(disposedBootstrapError('Bun'));
      if (reloadPromise) return reloadPromise;
      const operation = async () => {
        assertActive();
        if (state !== 'ready') await ready();
        assertActive();
        if (dev?.active) {
          const next = await loadDevImage(dev.artifact, options);
          try {
            assertActive();
            closeEvents();
            attachEvents(next);
            registration = configure(next.engine, { ownerId: 'bun' });
          } catch (error) {
            closeEvents();
            next.close();
            if (runtime && registration.isCurrent()) attachEvents(runtime);
            throw error;
          }
          const previous = runtime;
          runtime = next;
          eventFailure = undefined;
          previous?.close();
          return;
        }
        state = 'initializing';
        closeEvents();
        runtime?.close();
        runtime = undefined;
        registration = configureLazy(initialize, { ownerId: 'bun' });
        await ready();
        console.warn(
          '[bun] engine re-initialized. bun:ffi caches the library image: a rebuilt ' +
            'cdylib applies on the next process start (reload cannot swap bytes in-process).',
        );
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
    registration = configure(engine, { ownerId: 'bun' });
  });
  return client;
}
