import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addNumbersCodec, multiplyCodec } from '../generated/frame-codecs.js';
import { frameRegistry } from '../generated/frame-registry.js';
import { createFrameEngine, UnikitCommandError } from '@unikit-bridge/rustra/types';

type Outcome = {
  outcome: 'ok' | 'error';
  code?: string;
  response: string;
  input?: Record<string, string>;
  value?: Record<string, string>;
  canonical?: boolean;
};

type SeedEntry = {
  seed: string;
  command: 'addNumbers' | 'multiply';
  original: Outcome;
  truncated: Outcome;
};

type Fixture = { schemaVersion: number; seeds: SeedEntry[] };

const codecByCommand = { addNumbers: addNumbersCodec, multiply: multiplyCodec } as const;
const neutralInput = { a: 0, b: 0 } as const;

function repoRoot(): string {
  let current = dirname(fileURLToPath(import.meta.url));
  while (current !== dirname(current)) {
    if (['Cargo.toml', 'package.json', 'fuzz'].every((entry) => existsSync(join(current, entry))))
      return current;
    current = dirname(current);
  }
  throw new Error('repository root not found');
}

const ROOT = repoRoot();
const fixturePath = join(ROOT, 'fuzz', 'seed-frames.json');
const seedsDir = join(ROOT, 'fuzz', 'seeds');

function hexToBytes(hex: string): ArrayBuffer {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes.buffer;
}

function f64FromBits(bits: string): number {
  const view = new DataView(new ArrayBuffer(8));
  view.setBigUint64(0, BigInt(`0x${bits}`));
  return view.getFloat64(0);
}

function f64Bits(value: number): bigint {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0);
}

function typedInput(command: SeedEntry['command'], input: Record<string, string>) {
  return command === 'addNumbers'
    ? { a: BigInt(input.a!), b: BigInt(input.b!) }
    : { a: f64FromBits(input.aBits!), b: f64FromBits(input.bBits!) };
}

function scalarBits(command: SeedEntry['command'], value: number | bigint) {
  return command === 'addNumbers' ? BigInt(value) : f64Bits(Number(value));
}

function assertScalarType(
  command: SeedEntry['command'],
  value: unknown,
  label: string,
): asserts value is number | bigint {
  const expected = command === 'addNumbers' ? ['number', 'bigint'] : ['number'];
  assert.ok(
    expected.includes(typeof value),
    `${label}: decoded value must be ${expected.join(' | ')}, got ${typeof value}`,
  );
}

function expectedValue(command: SeedEntry['command'], value: Record<string, string>) {
  return command === 'addNumbers' ? BigInt(value.i64!) : f64FromBits(value.f64Bits!);
}

function engineReturning(response: ArrayBuffer, sent: Array<Uint8Array>) {
  return createFrameEngine(
    {
      invokeFrame(payload: ArrayBuffer): ArrayBuffer {
        sent.push(new Uint8Array(payload));
        return response;
      },
    },
    frameRegistry,
  );
}

void test('fuzz seed corpus: TypeScript agrees with the Rust oracle on every frame', async () => {
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as Fixture;
  assert.equal(fixture.schemaVersion, 1);
  assert.ok(fixture.seeds.length >= 100, 'expected the full fuzz seed corpus');

  let accepted = 0;
  let rejected = 0;

  for (const entry of fixture.seeds) {
    const seed = new Uint8Array(readFileSync(join(seedsDir, entry.seed)));
    const codec = codecByCommand[entry.command];
    assert.equal(seed[0]! | (seed[1]! << 8), codec.commandId, `${entry.seed}: command id`);

    const variants = [
      [entry.original, seed],
      [entry.truncated, seed.subarray(0, seed.length - 1)],
    ] as const;

    for (const [outcome, request] of variants) {
      const sent: Array<Uint8Array> = [];
      const engine = engineReturning(hexToBytes(outcome.response), sent);
      const label = `${entry.seed} (${request.length}B ${outcome.outcome})`;

      if (outcome.outcome === 'ok') {
        const result = await engine.invoke<{ value: number | bigint }>(
          entry.command,
          typedInput(entry.command, outcome.input!),
        );
        assertScalarType(entry.command, result.value, `${label}: decoded value`);
        assert.equal(
          scalarBits(entry.command, result.value),
          scalarBits(entry.command, expectedValue(entry.command, outcome.value!)),
          `${label}: decoded value`,
        );
        assert.equal(sent.length, 1, `${label}: one native call`);
        const canonical = sent[0]!;
        if (outcome.canonical) {
          assert.deepEqual(
            request,
            canonical,
            `${label}: TypeScript encoder must reproduce the canonical body Rust decoded`,
          );
        } else {
          assert.equal(outcome.canonical, false, `${label}: canonical flag`);
          assert.ok(
            request.length > canonical.length,
            `${label}: a non-canonical body is longer than its canonical encoding`,
          );
        }
        accepted += 1;
      } else {
        await assert.rejects(
          () => engine.invoke(entry.command, neutralInput),
          (error: unknown) => error instanceof UnikitCommandError && error.code === outcome.code,
          `${label}: expected ${outcome.code}`,
        );
        rejected += 1;
      }

      const response = hexToBytes(outcome.response);
      if (response.byteLength > 8) {
        const truncated = engineReturning(response.slice(0, response.byteLength - 1), []);
        await assert.rejects(
          () => truncated.invoke(entry.command, neutralInput),
          (error: unknown) =>
            error instanceof UnikitCommandError && error.code.startsWith('invoke.'),
          `${label}: a truncated response must reject with an invoke.* UnikitCommandError`,
        );
      }
    }
  }

  assert.ok(accepted > 0 && rejected > 0, 'corpus must exercise both outcomes');
});
