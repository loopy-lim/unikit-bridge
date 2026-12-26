import { readFileSync } from 'node:fs';

type Lane = 'unikit' | 'nitro' | 'nitroAsync';
type Run = {
  variant?: string;
  cases: { mode: string; nsPerItem: Record<Lane, { p50: number }> }[];
};

function median(values: number[]) {
  if (!values.length || !values.every((value) => Number.isFinite(value) && value > 0)) {
    throw new Error('Expected positive benchmark samples');
  }
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return (values[mid] + values[values.length - 1 - mid]) / 2;
}

function mobile(platform: 'android' | 'ios') {
  const path = `../docs/benchmark-receipts/single-call-${platform}.json`;
  const { runs }: { runs: Run[] } = JSON.parse(readFileSync(path, 'utf8'));
  const launches = runs.filter((run) => platform === 'ios' || run.variant === 'fixed-fields');
  function timings(lane: Lane) {
    return ['single', 'promiseAll', 'batch'].map((mode) => {
      const samples = launches.map(({ cases }) => {
        const result = cases.find((item) => item.mode === mode);
        if (!result) throw new Error(`Missing ${mode} in ${path}`);
        return result.nsPerItem[lane].p50;
      });
      return median(samples) / 1000;
    });
  }
  return {
    count: launches.length,
    unikit: timings('unikit'),
    nitro: timings('nitro'),
    nitroAsync: timings('nitroAsync'),
  };
}

export function benchmarkSummary() {
  const path = '../docs/benchmark-receipts/node-scaffold-batches.json';
  const { controlled } = JSON.parse(readFileSync(path, 'utf8'));
  const rounds: { mode: string; ms: number }[] = controlled.rounds;
  const time = (mode: string) => median(rounds.filter((r) => r.mode === mode).map((r) => r.ms));
  return {
    android: mobile('android'),
    ios: mobile('ios'),
    nodeRatio: time('promiseAll') / time('generatedBatch'),
  };
}

export type BenchmarkSummary = ReturnType<typeof benchmarkSummary>;
