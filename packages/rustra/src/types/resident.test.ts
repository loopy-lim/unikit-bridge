import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { withResident } from './index.js';
import { createNodeEngine } from '../node/index.js';
import { createBunEngine } from '../bun/index.js';

test('resident scope awaits work and releases once, including on failure', async () => {
  const events: string[] = [];
  const load = async () => 7;
  const use = async (id: number) => {
    await Promise.resolve();
    events.push(`use:${id}`);
    return id;
  };
  const release = async (id: number) => {
    events.push(`release:${id}`);
  };
  const fail = async () => {
    throw new Error('failed');
  };
  assert.equal(await withResident(load, use, release), 7);
  await assert.rejects(withResident(fail, use, release), /failed/);
  await assert.rejects(withResident(load, fail, release), /failed/);
  assert.deepEqual(events, ['use:7', 'release:7', 'release:7']);
  await assert.rejects(withResident(load, use, fail), /failed/);
  await assert.rejects(
    withResident(load, fail, fail),
    (error) => error instanceof AggregateError && error.errors.length === 2,
  );
});

for (const create of [createNodeEngine, createBunEngine]) {
  test(`${create.name} ignores a non-callable batch flag on JS transports`, async () => {
    const transport = { invoke: (command: string) => command };
    Object.defineProperty(transport, 'invokeBatch', { value: false });
    const engine = create(transport);
    assert.equal(engine.supports?.batch, 'per-entry');
    assert.deepEqual(await engine.invokeBatch([{ command: 'ping' }]), ['ping']);
  });

  test(`${create.name} forwards a wire batch without losing the transport receiver`, async () => {
    const transport = Object.assign(() => 'not the invoke method', {
      singles: 0,
      batches: 0,
      invoke() {
        this.singles++;
        return 'single';
      },
      invokeBatch(entries: { command: string }[]) {
        this.batches++;
        return entries.map((e) => e.command);
      },
    });
    const engine = create(transport);
    assert.equal(engine.supports?.batch, 'single-crossing');
    assert.deepEqual(await engine.invokeBatch([{ command: 'b' }, { command: 'a' }]), ['b', 'a']);
    assert.equal(transport.singles, 0);
    for (const options of [{ signal: new AbortController().signal }, { timeoutMs: 1000 }]) {
      assert.deepEqual(await engine.invokeBatch([{ command: 'x', options }]), ['single']);
    }
    assert.equal(transport.batches, 1);
    assert.equal(transport.singles, 2);
  });
}
