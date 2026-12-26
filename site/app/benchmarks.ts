import android from '../../docs/benchmark-receipts/single-call-android.json';
import ios from '../../docs/benchmark-receipts/single-call-ios.json';
import node from '../../docs/benchmark-receipts/node-scaffold-batches.json';

type Lane = 'unikit' | 'nitro' | 'nitroAsync';
type Run = {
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

function mobile(launches: Run[]) {
  function timings(lane: Lane) {
    return ['single', 'promiseAll', 'batch'].map((mode) => {
      const samples = launches.map(({ cases }) => {
        const result = cases.find((item) => item.mode === mode);
        if (!result) throw new Error(`Missing ${mode} in mobile benchmark`);
        return result.nsPerItem[lane].p50;
      });
      return { mode, value: median(samples) / 1000 };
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
  const promiseAll: number[] = [];
  const generatedBatch: number[] = [];
  for (const { mode, ms } of node.controlled.rounds) {
    if (mode === 'promiseAll') promiseAll.push(ms);
    if (mode === 'generatedBatch') generatedBatch.push(ms);
  }
  return {
    android: mobile(android.runs.filter((run) => run.variant === 'fixed-fields')),
    ios: mobile(ios.runs),
    nodeRatio: median(promiseAll) / median(generatedBatch),
  };
}

export type BenchmarkSummary = ReturnType<typeof benchmarkSummary>;
