import { expect, test } from 'bun:test';
import type { BenchAddInput } from '../../generated/types';
import { addProtocol, measureAdd } from './batch';

const add = ({ a, b }: BenchAddInput) => ({ value: a + b });

test('native batches do the same work as independent calls, with one invocation per group', async () => {
  let singles = 0;
  let batches = 0;
  const lane = {
    single(input: BenchAddInput) {
      singles++;
      return Promise.resolve(add(input));
    },
    batch(inputs: BenchAddInput[]) {
      batches++;
      return Promise.resolve(inputs.map(add));
    },
  };
  const cases = await measureAdd({ unikit: lane, nitro: lane, nitroAsync: lane });
  const { calls, rounds, warmup, width } = addProtocol;
  expect(cases.map(({ mode }) => mode)).toEqual(['single', 'promiseAll', 'batch']);
  expect(singles).toBe(3 * 2 * (rounds + warmup) * calls);
  expect(batches).toBe((3 * (rounds + warmup) * calls) / width);
  const reversed = {
    ...lane,
    batch: (inputs: BenchAddInput[]) => Promise.resolve(inputs.map(add).reverse()),
  };
  await expect(measureAdd({ unikit: lane, nitro: reversed, nitroAsync: lane })).rejects.toThrow(
    'nitro batch mismatch',
  );
});
