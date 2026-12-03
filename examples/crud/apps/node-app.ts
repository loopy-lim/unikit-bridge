/** Generated Node CRUD client: one opted-in persistent Rust runtime owns the store. */
import assert from 'node:assert/strict';
import {
  createItem,
  deleteItem,
  getItems,
  itemChanges,
  itemSummary,
  listItems,
  unikit,
  updateItem,
} from '../generated/node.js';

import { createItemReader } from './read-cache.js';

const reader = createItemReader(async (ids) => (await getItems({ ids })).items);
let revision = '0';
async function refresh() {
  const delta = await itemChanges({ since: revision });
  if (delta.reset) reader.clear();
  else for (const id of delta.ids) reader.invalidate(id);
  revision = delta.revision;
}

try {
  const { item } = await createItem({ name: 'retained across calls', value: 7 });
  await refresh();
  const first = await Promise.all([reader.get(item.id), reader.get(item.id)]);
  assert.deepEqual(first, [item, item]);
  const updated = await updateItem({ id: item.id, name: 'updated', value: 9 });
  assert.equal(updated.item?.value, 9);
  const other = await createItem({ name: 'below the filter', value: 0 });
  await refresh();
  const rows = await Promise.all([reader.get(item.id), reader.get(other.item.id)]);
  assert.equal(rows[0]?.value, 9);
  assert.equal(rows[1]?.value, 0);
  assert.deepEqual(await itemSummary({}), { count: 2, totalValue: '9' });
  assert.equal((await listItems({ minValue: 8 })).items.length, 1);
  assert.equal((await deleteItem({ id: item.id })).deleted, true);
  await refresh();
  assert.equal(await reader.get(item.id), null);
  assert.equal((await deleteItem({ id: other.item.id })).deleted, true);
  console.log('[crud] PASS — generated create/read/update/list/delete share one Rust store');
} finally {
  reader.clear();
  unikit.dispose();
}
