import type { Item } from '../generated/types.js';

type Entry = {
  id: string;
  promise: Promise<Item | null>;
  resolve: (item: Item | null) => void;
  reject: (reason: unknown) => void;
};

export function createItemReader(fetchBatch: (ids: string[]) => Promise<(Item | null)[]>) {
  const cache = new Map<string, Item | null>();
  const pending = new Map<string, Entry>();
  const queue: Entry[] = [];
  let draining = false;
  let outstanding = 0;

  async function readBatch(batch: Entry[]): Promise<void> {
    try {
      const items = await fetchBatch(batch.map(({ id }) => id));
      if (
        items.length !== batch.length ||
        items.some((item, i) => item !== null && item.id !== batch[i]?.id)
      ) {
        throw new Error('getItems response does not match request IDs');
      }
      for (const [i, entry] of batch.entries()) {
        const item = items[i] ?? null;
        if (pending.get(entry.id) === entry) {
          pending.delete(entry.id);
          if (item === null || item.name.length <= 4096) {
            if (cache.size >= 256) cache.delete(cache.keys().next().value!);
            cache.set(entry.id, item === null ? null : { ...item });
          }
        }
        entry.resolve(item);
      }
    } catch (error) {
      if (
        batch.length > 1 &&
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'crud.batch_too_large'
      ) {
        const mid = Math.ceil(batch.length / 2);
        await readBatch(batch.slice(0, mid));
        await readBatch(batch.slice(mid));
        return;
      }
      for (const entry of batch) {
        if (pending.get(entry.id) === entry) pending.delete(entry.id);
        entry.reject(error);
      }
    }
  }

  async function drain() {
    while (queue.length) {
      const batch = queue.splice(0, 128);
      await readBatch(batch);
      outstanding -= batch.length;
    }
    draining = false;
  }

  const copy = (item: Item | null) => (item === null ? null : { ...item });
  return {
    get(id: string): Promise<Item | null> {
      const cached = cache.get(id);
      if (cached !== undefined) return Promise.resolve(copy(cached));
      const active = pending.get(id);
      if (active) return active.promise.then(copy);
      if (outstanding >= 512 || id.length > 128)
        return Promise.reject(new RangeError('read queue or ID exceeds limit'));
      let resolve!: Entry['resolve'];
      let reject!: Entry['reject'];
      const promise = new Promise<Item | null>((onValue, onError) => {
        resolve = onValue;
        reject = onError;
      });
      const entry = { id, promise, resolve, reject };
      pending.set(id, entry);
      queue.push(entry);
      outstanding++;
      if (!draining) {
        draining = true;
        queueMicrotask(() => void drain());
      }
      return promise.then(copy);
    },
    invalidate(id: string) {
      cache.delete(id);
      pending.delete(id);
    },
    clear() {
      cache.clear();
      pending.clear();
    },
  };
}
