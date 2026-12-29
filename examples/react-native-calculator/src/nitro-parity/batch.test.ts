import { expect, test } from 'bun:test';
import type { BenchAddInput } from '../../generated/types';
import { addProtocol, measureAdd } from './batch';

const add = ({ a, b }: BenchAddInput) => ({ value: a + b });

test('native batches do the same work as independent calls, with one invocation per group', async () => {
  let singles = 0;
  let batches = 0;
  let pending = 0;
  const peak = [0, 0];
  const { calls, rounds, warmup, width } = addProtocol;
  const callsPerMode = 3 * (rounds + warmup) * calls;
  const lane = {
    async single(input: BenchAddInput) {
      const mode = singles++ < callsPerMode ? 0 : 1;
      peak[mode] = Math.max(peak[mode], ++pending);
      await Promise.resolve();
      pending--;
      return add(input);
    },
    batch(inputs: BenchAddInput[]) {
      batches++;
      return Promise.resolve(inputs.map(add));
    },
  };
  const cases = await measureAdd({ unikit: lane, nitro: lane, nitroAsync: lane });
  expect(cases.map(({ mode }) => mode)).toEqual(['single', 'promiseAll', 'batch']);
  expect(peak).toEqual([1, width]);
  expect(singles).toBe(2 * callsPerMode);
  expect(batches).toBe(callsPerMode / width);
  const reversed = {
    ...lane,
    batch: (inputs: BenchAddInput[]) => Promise.resolve(inputs.map(add).reverse()),
  };
  await expect(measureAdd({ unikit: lane, nitro: reversed, nitroAsync: lane })).rejects.toThrow(
    'nitro batch mismatch',
  );
});
