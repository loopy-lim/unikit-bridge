import type { BenchAddInput, BenchAddOutput } from '../../generated/types';
import { summary } from './measurement';

type Lane = {
  single(input: BenchAddInput): Promise<BenchAddOutput>;
  batch(inputs: BenchAddInput[]): Promise<BenchAddOutput[]>;
};

export const addProtocol = { rounds: 18, warmup: 6, calls: 512, width: 32 };

export async function measureAdd(lanes: Record<'unikit' | 'nitro' | 'nitroAsync', Lane>) {
  const { rounds, warmup, calls, width } = addProtocol;
  const inputs = Array.from({ length: width }, (_, i) => ({ a: i + 0.25, b: i * 3 - 10.5 }));
  const expected = inputs.map(({ a, b }) => a + b);
  const order = ['unikit', 'nitro', 'nitroAsync'] as const;
  const cases = [];
  for (const mode of ['single', 'promiseAll', 'batch'] as const) {
    const samples: Record<keyof typeof lanes, number[]> = { unikit: [], nitro: [], nitroAsync: [] };
    for (let round = 0; round < warmup + rounds; round++) {
      for (let offset = 0; offset < order.length; offset++) {
        const direction = round % 2 ? offset : order.length - offset;
        const name = order[(round + direction) % order.length];
        const lane = lanes[name];
        const start = performance.now();
        if (mode === 'single') {
          for (let i = 0; i < calls; i++) {
            const index = i % width;
            // 단건 지연을 재므로 다음 호출은 이전 Promise가 끝난 뒤에 시작한다.
            // react-doctor-disable-next-line async-await-in-loop
            const result = await lane.single(inputs[index]);
            if (result.value !== expected[index])
              throw Error(`${name} single mismatch at ${index}`);
          }
        } else {
          for (let i = 0; i < calls / width; i++) {
            const results =
              mode === 'batch'
                ? await lane.batch(inputs)
                : await Promise.all(inputs.map((input) => lane.single(input)));
            if (results.length !== width) throw Error(`${name} batch length mismatch`);
            for (let j = 0; j < width; j++) {
              if (results[j].value !== expected[j]) throw Error(`${name} batch mismatch at ${j}`);
            }
          }
        }
        const nsPerItem = ((performance.now() - start) * 1e6) / calls;
        if (round >= warmup) samples[name].push(nsPerItem);
      }
    }
    cases.push({
      mode,
      width: mode === 'single' ? 1 : width,
      nsPerItem: {
        unikit: summary(samples.unikit),
        nitro: summary(samples.nitro),
        nitroAsync: summary(samples.nitroAsync),
      },
    });
  }
  return cases;
}
