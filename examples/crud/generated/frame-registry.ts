// ── unikit generated ────────────────────────────────────────
// File:   frame-registry.ts
// Source: schema.json (single source of truth for this file)
// Regen:  rustra codegen --config unikit.json
// Stage:  schema → ts codec renderer
// DO NOT EDIT — changes will be overwritten and fail codegen --check.
// ────────────────────────────────────────────────────────────

import { createItemCodec, deleteItemCodec, getItemCodec, getItemsComplexCodec, itemChangesCodec, itemSummaryCodec, listItemsCodec, updateItemCodec } from './frame-codecs.js';

export const frameRegistry = new Map<string, import('@unikit-bridge/rustra/types').FrameCodec<any, any>>([
  // route: postcard
  ['createItem', createItemCodec],
  // route: postcard
  ['deleteItem', deleteItemCodec],
  // route: postcard
  ['getItem', getItemCodec],
  // route: complex
  ['getItems', getItemsComplexCodec],
  // route: postcard
  ['itemChanges', itemChangesCodec],
  // route: postcard
  ['itemSummary', itemSummaryCodec],
  // route: postcard
  ['listItems', listItemsCodec],
  // route: postcard
  ['updateItem', updateItemCodec],
]);
