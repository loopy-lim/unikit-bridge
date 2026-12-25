/** @unikit-bridge/bun — Bun JSON transport and FFI adapter. */
export type {
  EngineClient,
  BootstrapState,
  UnikitError,
  FrameCodec,
  FrameNative,
  FrameEngineOptions,
  InvokeOptions,
  FrameEngine,
  EngineSupports,
} from '../types/index.js';
export {
  UnikitCommandError,
  configure,
  configureLazy,
  disposedBootstrapError,
  ensureConfigured,
  invoke,
  createFrameEngine,
  createJsonEngine,
} from '../types/index.js';
import { createJsonEngine, type JsonWireBatchTransport } from '../types/index.js';
import { BUN_ENGINE_SUPPORTS } from './bun-ffi.js';
export { BUN_ENGINE_SUPPORTS, BUN_FRAME_ENGINE_SUPPORTS } from './bun-ffi.js';

export type BunInvokeTransport = JsonWireBatchTransport;

export function createBunEngine(transport: BunInvokeTransport) {
  const invokeBatch =
    typeof transport.invokeBatch === 'function' ? transport.invokeBatch.bind(transport) : undefined;
  return createJsonEngine(
    { invoke: (command, args) => transport.invoke(command, args), invokeBatch },
    undefined,
    { ...BUN_ENGINE_SUPPORTS, batch: invokeBatch ? 'single-crossing' : 'per-entry' },
  );
}

export type { BunFfiEngineOptions, BunFfiRuntime } from './bun-ffi-library.js';
export { createBunFfiEngine, createBunBootstrap } from './bun-ffi.js';
export type { BunBootstrap } from './bun-ffi.js';
export type { BunEventBridge, BunEventBridgeOptions, BunEventDrainSource } from './bun-events.js';
export { createBunEventBridge } from './bun-events.js';
export type {
  BunEventSubscription,
  BunEventSubscriptionOptions,
} from './bun-event-subscription.js';
export { createBunEventSubscription } from './bun-event-subscription.js';
export type { BunChannel, BunChannelCallback, BunChannelBytesCallback } from './bun-channels.js';
export { createBunChannelBridge, createBunChannelBytesBridge } from './bun-channels.js';
