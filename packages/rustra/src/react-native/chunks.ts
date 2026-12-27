export async function forEachChunk(
  bytes: Uint8Array,
  consume: (chunk: Uint8Array, offset: number) => Promise<void>,
  options: { size?: number; signal?: AbortSignal } = {},
): Promise<void> {
  const { size = 65536, signal } = options;
  if (!Number.isInteger(size) || size < 1 || size > 65536)
    throw new RangeError('Chunk size must be between 1 and 65536 bytes');
  const check = () => {
    if (signal?.aborted) throw signal.reason ?? new Error('Chunk transfer aborted');
  };
  check();
  for (let offset = 0; offset < bytes.length; offset += size) {
    if (offset) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    check();
    await consume(bytes.subarray(offset, offset + size), offset);
    check();
  }
}
