import assert from 'node:assert/strict';
import test from 'node:test';
import { createItemReader } from '../apps/read-cache.js';

const tooLarge = Object.assign(new Error('item strings exceed limit'), {
  code: 'crud.batch_too_large',
});
const item = (id: string) => ({ id, name: id, value: 1 });

void test('a batch over the byte limit succeeds in smaller batches', async () => {
  const calls: string[][] = [];
  const reader = createItemReader(async (ids) => {
    calls.push([...ids]);
    if (ids.length > 2) throw tooLarge;
    return ids.map(item);
  });
  const ids = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(await Promise.all(ids.map((id) => reader.get(id))), ids.map(item));
  assert.deepEqual(calls[0], ids);
});

void test('an oversized item rejects alone while its siblings succeed', async () => {
  const calls: string[][] = [];
  const reader = createItemReader(async (ids) => {
    calls.push([...ids]);
    if (ids.includes('large')) throw tooLarge;
    return ids.map(item);
  });
  const ids = ['a', 'large', 'b'];
  assert.deepEqual(await Promise.allSettled(ids.map((id) => reader.get(id))), [
    { status: 'fulfilled', value: item('a') },
    { status: 'rejected', reason: tooLarge },
    { status: 'fulfilled', value: item('b') },
  ]);
  assert.deepEqual(calls[0], ids);
  assert.equal(calls.filter((batch) => batch.length === 1 && batch[0] === 'large').length, 1);
});

void test('a different error code rejects the whole batch without a retry', async () => {
  const error = Object.assign(new Error('crud.batch_too_large'), { code: 'crud.unavailable' });
  const calls: string[][] = [];
  const reader = createItemReader(async (ids) => {
    calls.push([...ids]);
    throw error;
  });
  const ids = ['a', 'b'];
  await Promise.all(ids.map((id) => assert.rejects(reader.get(id), (reason) => reason === error)));
  assert.deepEqual(calls, [ids]);
});
