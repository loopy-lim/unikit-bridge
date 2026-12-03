import assert from 'node:assert/strict';
import test from 'node:test';
import { createItemReader } from '../apps/read-cache.js';

void test('129 distinct reads are split into batches of at most 128', async () => {
  const calls: string[][] = [];
  const reader = createItemReader(async (ids) => {
    calls.push([...ids]);
    return ids.map((id) => ({ id, name: id, value: 1 }));
  });
  const ids = Array.from({ length: 129 }, (_, i) => String(i));
  const items = await Promise.all(ids.map((id) => reader.get(id)));
  assert.deepEqual(
    items.map((item) => item?.id),
    ids,
  );
  assert.deepEqual(
    calls.map((batch) => batch.length),
    [128, 1],
  );
});

void test('a 4096-character name is cached, but a 4097-character name is fetched again', async () => {
  let calls = 0;
  const reader = createItemReader(async (ids) => {
    const value = ++calls;
    return ids.map((id) => ({ id, name: 'x'.repeat(Number(id)), value }));
  });
  for (const values of [
    [1, 1],
    [1, 2],
  ]) {
    const items = await Promise.all([reader.get('4096'), reader.get('4097')]);
    assert.deepEqual(
      items.map((item) => item?.value),
      values,
    );
  }
});

void test('misordered results reject the whole batch and both IDs can be retried', async () => {
  let calls = 0;
  const reader = createItemReader(async (ids) => {
    const items = ids.map((id) => ({ id, name: id, value: 1 }));
    return ++calls === 1 ? items.reverse() : items;
  });
  const ids = ['a', 'b'];
  await Promise.all(ids.map((id) => assert.rejects(reader.get(id))));
  const retried = await Promise.all(ids.map((id) => reader.get(id)));
  assert.deepEqual(
    retried.map((item) => item?.id),
    ids,
  );
  assert.equal(calls, 2);
});
