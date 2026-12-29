// ── unikit generated ────────────────────────────────────────
// File:   index.ts
// Source: schema.json (single source of truth for this file)
// Regen:  rustra codegen --config unikit.json
// Stage:  rust-probe schema → ts renderer
// DO NOT EDIT — changes will be overwritten and fail codegen --check.
// ────────────────────────────────────────────────────────────

export * from './commands.js';

async function loadHost(): Promise<typeof import('./node.js') | typeof import('./bun.js') | typeof import('./tauri.js')> {
  if ('__TAURI__' in globalThis || '__TAURI_INTERNALS__' in globalThis) return import('./tauri.js');
  if (typeof process !== 'undefined' && !(process as { browser?: boolean }).browser) {
    return 'Bun' in globalThis ? import('./bun.js') : import('./node.js');
  }
  return import('./tauri.js');
}

export const { unikit } = await loadHost();
