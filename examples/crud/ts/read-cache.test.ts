import assert from 'node:assert/strict';
import test from 'node:test';
import { createItemReader } from '../apps/read-cache.js';
import type { Item } from '../generated/types.js';

function item(id: string, value = 1): Item {
  return { id, name: id, value };
}

function gate<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

void test('batches distinct IDs and shares outstanding and cached results', async () => {
  const calls: string[][] = [];
  const started = gate<void>();
  const released = gate<void>();
  const reader = createItemReader(async (ids) => {
    calls.push([...ids]);
    started.resolve();
    await released.promise;
    return ids.map((id) => (id === 'missing' ? null : item(id)));
  });
  const first = [reader.get('b'), reader.get('a'), reader.get('b'), reader.get('missing')];
  await started.promise;
  const pending = reader.get('a');
  released.resolve();
  assert.deepEqual(await Promise.all([...first, pending]), [
    item('b'),
    item('a'),
    item('b'),
    null,
    item('a'),
  ]);
  assert.deepEqual(await reader.get('b'), item('b'));
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0]!.sort(), ['a', 'b', 'missing']);
});

for (const action of ['invalidate', 'clear'] as const) {
  void test(`${action} prevents a late response from repopulating the cache`, async () => {
    const started = gate<void>();
    const old = gate<Item[]>();
    let calls = 0;
    const reader = createItemReader(async (ids) => {
      if (++calls === 1) {
        started.resolve();
        return old.promise;
      }
      return ids.map((id) => item(id, 2));
    });
    const pending = reader.get('x');
    await started.promise;
    if (action === 'clear') reader.clear();
    else reader.invalidate('x');
    old.resolve([item('x', 1)]);
    await pending;
    assert.deepEqual(await reader.get('x'), item('x', 2));
    assert.deepEqual(await reader.get('x'), item('x', 2));
    assert.equal(calls, 2);
  });
}

void test('a failed batch rejects each caller and does not poison retries', async () => {
  let calls = 0;
  const reader = createItemReader(async (ids) => {
    if (++calls === 1) throw new Error('offline');
    return ids.map((id) => item(id));
  });
  await Promise.all(['a', 'b', 'a'].map((id) => assert.rejects(reader.get(id), /offline/)));
  assert.deepEqual(await Promise.all([reader.get('b'), reader.get('a')]), [item('b'), item('a')]);
  assert.equal(calls, 2);
});

void test('readers are isolated and invalidating one key leaves its peers cached', async () => {
  const calls: string[][] = [];
  const a = createItemReader(async (ids) => {
    calls.push([...ids]);
    return ids.map((id) => item(id, calls.length));
  });
  const b = createItemReader(async (ids) => ids.map((id) => item(id, 42)));
  await Promise.all([a.get('x'), a.get('y')]);
  assert.deepEqual(await b.get('x'), item('x', 42));
  a.invalidate('x');
  assert.deepEqual(await a.get('y'), item('y', 1));
  assert.deepEqual(await a.get('x'), item('x', 2));
  a.clear();
  assert.deepEqual(await Promise.all([a.get('x'), a.get('y')]), [item('x', 3), item('y', 3)]);
  assert.equal(calls.length, 3);
  assert.deepEqual(await b.get('x'), item('x', 42));
});
