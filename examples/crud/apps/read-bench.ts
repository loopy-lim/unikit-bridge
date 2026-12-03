import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createItem, getItem, getItems, unikit } from '../generated/node.js';
import type { Item } from '../generated/types.js';
import { createItemReader } from './read-cache.js';

try {
  const rows: Item[] = [];
  for (let value = 0; value < 128; value++) {
    rows.push((await createItem({ name: `item-${value}`, value })).item);
  }
  let batchCalls = 0;
  const reader = createItemReader(async (ids) => {
    batchCalls++;
    return (await getItems({ ids })).items;
  });
  const collect = async (batch: boolean) => {
    reader.clear();
    batchCalls = 0;
    const start = performance.now();
    const result = [];
    if (batch) result.push(...(await Promise.all(rows.map(({ id }) => reader.get(id)))));
    else for (const { id } of rows) result.push((await getItem({ id })).item);
    const ms = performance.now() - start;
    assert.deepEqual(result, rows);
    assert.equal(batchCalls, batch ? 1 : 0);
    return ms;
  };
  await collect(false);
  await collect(true);
  for (let round = 0; round < 8; round++) {
    for (const batch of round % 2 ? [true, false] : [false, true]) {
      console.log(
        JSON.stringify({ round, path: batch ? 'batch' : 'serial', ms: await collect(batch) }),
      );
    }
  }
} finally {
  unikit.dispose();
}
