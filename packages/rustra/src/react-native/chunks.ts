function nextFrame(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const resume = () => {
      signal?.removeEventListener('abort', abort);
      resolve();
    };
    let cancel: () => void;
    const abort = () => {
      cancel();
      resume();
    };
    if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
      const id = requestAnimationFrame(resume);
      cancel = () => cancelAnimationFrame(id);
    } else {
      const id = setTimeout(resume, 0);
      cancel = () => clearTimeout(id);
    }
    signal?.addEventListener('abort', abort, { once: true });
  });
}

const now = () => globalThis.performance?.now() ?? Date.now();

export async function forEachChunk(
  bytes: Uint8Array,
  consume: (chunk: Uint8Array, offset: number) => Promise<void>,
  options: { size?: number; signal?: AbortSignal; frameBudgetMs?: number } = {},
): Promise<void> {
  const { size = 65536, signal, frameBudgetMs = 4 } = options;
  if (!Number.isInteger(size) || size < 1 || size > 65536)
    throw new RangeError('Chunk size must be between 1 and 65536 bytes');
  if (!Number.isFinite(frameBudgetMs) || frameBudgetMs < 0)
    throw new RangeError('Frame budget must be a finite non-negative number');
  const check = () => {
    if (signal?.aborted) throw signal.reason ?? new Error('Chunk transfer aborted');
  };
  check();
  let start = now();
  for (let offset = 0; offset < bytes.length; offset += size) {
    if (offset && now() - start >= frameBudgetMs) {
      await nextFrame(signal);
      check();
      start = now();
    }
    await consume(bytes.subarray(offset, offset + size), offset);
    check();
  }
}
