import { Platform } from 'react-native';
import { NitroModules } from 'react-native-nitro-modules';
import nitroPackage from 'react-native-nitro-modules/package.json';
import type { NitroBench } from 'nitro-bench';
import UnikitCalculator from 'unikit-calculator';
import { getUnikitNative } from '@unikit-bridge/generated-react-native';
import {
  CODEC_SCALAR_BATCH,
  CODEC_SCALAR_BATCH_SNAPSHOT,
  CODEC_TYPED,
} from '@unikit-bridge/rustra/types';
import { benchAdd, divide, unikit } from '../../generated/react-native';
import { frameRegistry } from '../../generated/frame-registry';
import { GENERATED_CONTRACT_HASH } from '../../generated/contract';
import { UNIKIT_BUILD_FINGERPRINT } from '../build-fingerprint';
import { addProtocol, measureAdd } from './batch';

export async function runBatchComparison(progress: (message: string) => void) {
  if (__DEV__ || !(globalThis as { HermesInternal?: unknown }).HermesInternal)
    throw Error('batch comparison requires Hermes Release');
  const startedAt = new Date().toISOString();
  const engine = await unikit.ready();
  const native = getUnikitNative();
  const id = frameRegistry.get(benchAdd.commandId)!.commandId;
  if (
    engine.supports?.batch !== 'single-crossing' ||
    !native.invokeTypedBatch ||
    !native.invokeTypedBatchById ||
    !native.invokeTypedById ||
    !((native.getCodecCapabilities?.(id) ?? 0) & CODEC_TYPED)
  )
    throw Error('benchAdd must have a static typed JSI batch route');
  const mask = native.getCodecCapabilities?.(id) ?? 0;
  const scalarBatch = !!(mask & CODEC_SCALAR_BATCH);
  const nativeSnapshot = !!(mask & CODEC_SCALAR_BATCH_SNAPSHOT);
  if (nativeSnapshot) {
    const inputs = [
      {
        get a() {
          inputs.length = 0;
          return 1;
        },
        b: 2,
      },
      { a: 3, b: 4 },
    ];
    const result = await benchAdd.batch(inputs);
    if (inputs.length || JSON.stringify(result) !== '[{"value":3},{"value":7}]')
      throw Error('benchAdd batch did not preserve input references');
  }
  if (scalarBatch) {
    const probe = native.invokeTypedScalarBatch?.(id, [
      { a: 1, b: 2 },
      { a: 3, b: 4 },
    ]);
    if (JSON.stringify(probe) !== '[{"value":3},{"value":7}]')
      throw Error('benchAdd scalar batch probe failed');
    try {
      await divide.batch([
        { a: 8, b: 2 },
        { a: 5, b: 0 },
      ]);
      throw Error('divide batch accepted a zero divisor');
    } catch (error) {
      if (!String(error).includes('math.divide_by_zero')) throw error;
    }
  }
  const nitro = NitroModules.createHybridObject<NitroBench>('NitroBench');
  progress('Comparing single calls and native batches');
  const cases = await measureAdd({
    unikit: { single: benchAdd, batch: benchAdd.batch },
    nitro: {
      single: (input) => Promise.resolve(nitro.benchAdd(input)),
      batch: (inputs) => Promise.resolve(nitro.benchAddBatch(inputs)),
    },
    nitroAsync: {
      single: (input) => nitro.benchAddAsync(input),
      batch: (inputs) => nitro.benchAddBatchAsync(inputs),
    },
  });
  const receipt = {
    contract: 'unikit-nitro-add/v1',
    runId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    startedAt,
    platform: Platform.OS,
    runtime: 'Hermes',
    release: true,
    nitroVersion: nitroPackage.version,
    fingerprint: UNIKIT_BUILD_FINGERPRINT,
    generatedContract: GENERATED_CONTRACT_HASH,
    scalarBatch,
    nativeSnapshot,
    protocol: addProtocol,
    cases,
  };
  const json = JSON.stringify(receipt);
  if (Platform.OS === 'ios') {
    const filename = UnikitCalculator.writeBenchmarkReceipt?.(json);
    if (filename !== 'unikit-benchmark-receipt.json') throw Error('iOS add receipt unavailable');
  }
  console.log(`UNIKIT_NITRO_ADD=${json}`);
  return receipt;
}
