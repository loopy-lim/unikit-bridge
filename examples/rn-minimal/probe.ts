import { createFastEngine, getUnikitNative } from '@unikit-bridge/rustra/react-native';
import { frameRegistry } from './generated/frame-registry';
import { GENERATED_CONTRACT_HASH } from './generated/contract';

export async function runProbe() {
  const native = getUnikitNative();
  const batch = native.invokeFrameBatch?.bind(native);
  let batches = 0;
  let singles = 0;
  let sent = 0;
  let received = 0;
  const engine = createFastEngine(
    {
      ...native,
      invokeFrame(frame) {
        singles++;
        sent += frame.byteLength;
        const result = native.invokeFrame(frame);
        received += result.byteLength;
        return result;
      },
      invokeFrameBatch:
        batch &&
        ((frames) => {
          batches++;
          for (const frame of frames) sent += frame.byteLength;
          const results = batch(frames);
          for (const result of results) received += result.byteLength;
          return results;
        }),
    },
    { frameCodecs: frameRegistry, contractHash: GENERATED_CONTRACT_HASH },
  );
  const rows: string[] = [];
  async function sample(label: string, run: () => Promise<void>) {
    await run();
    batches = singles = sent = received = 0;
    const times: number[] = [];
    let maxDelay = 0;
    for (let i = 0; i < 32; i++) {
      const start = performance.now();
      const timer = new Promise<number>((resolve) =>
        setTimeout(() => resolve(performance.now() - start), 0),
      );
      await run();
      times.push(performance.now() - start);
      maxDelay = Math.max(maxDelay, await timer);
    }
    times.sort((a, b) => a - b);
    rows.push(
      `${label}: ${singles} single / ${batches} batch\n` +
        `p50 ${times[15].toFixed(2)} · p95 ${times[30].toFixed(2)} · timer max ${maxDelay.toFixed(2)} ms\n` +
        `TX ${sent} B · RX ${received} B`,
    );
  }
  async function add(i: number) {
    if ((await engine.invoke<number>('add', [i, 1])) !== i + 1) throw new Error('Incorrect sum');
  }
  await sample('32 sequential', async () => {
    for (let i = 0; i < 32; i++) await add(i);
  });
  await sample('32 concurrent', async () => {
    await Promise.all(Array.from({ length: 32 }, (_, i) => add(i)));
  });
  if (frameRegistry.has('echo_chunk')) {
    for (const size of [1024, 65536]) {
      const bytes = new Uint8Array(size).fill(42);
      await sample(`Echo ${size} B`, async () => {
        const output = new Uint8Array(await engine.invoke<ArrayBuffer>('echo_chunk', [bytes]));
        if (output.length !== size || output[size - 1] !== 42) throw new Error('Incorrect echo');
      });
    }
  }
  return rows.join('\n\n');
}
