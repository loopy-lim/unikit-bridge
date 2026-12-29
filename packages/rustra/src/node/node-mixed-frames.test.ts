import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UnikitCommandError } from '../types/index.js';
import { createNodeLoopTransport } from './node-loop.js';
import {
  encodeFrameGroup,
  encodeMixedRequest,
  mixedFrameReader,
  type MixedOptions,
} from './node-mixed-frames.js';

const options: MixedOptions = {
  frameInputs: new Map<string, string[] | Record<string, string>>([
    ['add', ['int32', 'int32']],
    ['echo', { message: 'string' }],
  ]),
  frameCodecs: new Map(
    ['add', 'echo'].map((command) => [
      command,
      {
        commandId: 7,
        encode: () => Uint8Array.of(7, 0).buffer,
        decode: () => ({ ok: true, result: 42 }),
      },
    ]),
  ),
};

void test('Node Frame eligibility does not coerce, call getters or replace invalid UTF-16', () => {
  let reads = 0;
  for (const args of [
    [1, 2.5],
    [1, 2 ** 31],
    [1, Infinity],
    [1, '2'],
    [1, 2n],
    [1],
    [1, 2, 3],
    new Proxy([1, 2], {
      get() {
        reads++;
        return 1;
      },
    }),
  ])
    assert.equal(encodeMixedRequest(options, 1, 'add', args), undefined);
  for (const args of [
    { message: '\ud800' },
    { message: 'x'.repeat(257) },
    { message: null },
    { message: 'ok', ignored: 1n },
    {
      message: 'x',
      toJSON() {
        reads++;
      },
    },
    {
      get message() {
        reads++;
        return 'x';
      },
    },
  ])
    assert.equal(encodeMixedRequest(options, 1, 'echo', args), undefined);
  assert.equal(reads, 0);
  assert.ok(encodeMixedRequest(options, 1, 'echo', { message: '안녕 🌏' }));
  assert.ok(encodeMixedRequest(options, 1, 'echo', { message: 'x'.repeat(256) }));
  assert.ok(encodeMixedRequest(options, 2, 'add', [-2147483648, 2147483647]));
  assert.equal(encodeMixedRequest(options, 0x100000000, 'add', [1, 2]), undefined);
  assert.equal(encodeMixedRequest(options, 3, 'other', [1, 2]), undefined);
});

void test('a session only recycles small encoding buffers after copying a whole write', () => {
  const pool: Uint8Array[] = [];
  const codec = options.frameCodecs!.get('add')!;
  const mixed = {
    ...options,
    frameCodecs: new Map([
      [
        'add',
        {
          ...codec,
          encodeInto(args: unknown, reuse?: Uint8Array) {
            const out = reuse!;
            out.set([7, 0, (args as number[])[0]!]);
            return out.subarray(0, 3);
          },
        },
      ],
    ]),
  };
  const encode = (i: number) => encodeMixedRequest(mixed, i, 'add', [i, 0], pool)!;
  const items = Array.from({ length: 256 }, (_, i) => encode(i));
  assert.equal(pool.length, 0);
  const sent = encodeFrameGroup(items, pool);
  assert.equal(pool.length, 256);
  const next = encode(99);
  assert.equal(next.scratch, items[255]!.scratch);
  for (let i = 0; i < 256; i++) assert.equal(sent[3 + 11 * i + 10], i);
});

void test('mixed responses survive every header and body split and leave the next JSON line untouched', () => {
  const frame = Buffer.from([0, 10, 0, 0, 0, 9, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 10]);
  const combined = Buffer.concat([frame, frame, Buffer.from('{}\n')]);
  for (let cut = 1; cut <= frame.length; cut++) {
    const replies: number[] = [];
    const read = mixedFrameReader((id, bytes) => {
      assert.equal(id, 10);
      replies.push(bytes[8]!);
    });
    assert.equal(read(combined.subarray(0, cut), 0), cut);
    let offset = cut;
    while (offset < frame.length * 2) {
      const next = read(combined, offset);
      assert.ok(next > offset);
      offset = next;
    }
    assert.equal(read(combined, offset), frame.length * 2);
    assert.deepEqual(replies, [10, 10]);
  }
});

void test(
  'overlapping request slots keep their full ids during reorder and disposal',
  { timeout: 10000 },
  async () => {
    const child = `const pending = [];
    require('node:readline').createInterface({input:process.stdin}).on('line', line => {
      const {id, command, args} = JSON.parse(line);
      if (command !== 'echo') return;
      pending.push({ id, ok:true, result:args });
      if (pending.length === 4097) {
        for(const reply of pending.reverse()) console.log(JSON.stringify(reply));
      }
    });`;
    const runtime = createNodeLoopTransport({ command: 'node', args: ['-e', child] });
    try {
      const ids = Array.from({ length: 4097 }, (_, i) => i);
      assert.deepEqual(await Promise.all(ids.map((i) => runtime.invoke('echo', i))), ids);
      const rejected = Promise.allSettled(ids.map((i) => runtime.invoke('hold', i)));
      runtime.dispose();
      for (const result of await rejected) {
        assert.equal(result.status, 'rejected');
        assert.ok(result.reason instanceof UnikitCommandError);
        assert.equal(result.reason.code, 'transport.unavailable');
      }
    } finally {
      runtime.dispose();
    }
  },
);

void test('NDJSON-only hosts can advertise a request line limit independently of Frame', async () => {
  const child = `require('node:readline').createInterface({input:process.stdin}).on('line', line => {
    const {id, command} = JSON.parse(line);
    const result = command === '__unikit_capabilities' ? { maxLineBytes: 512 } : 42;
    console.log(JSON.stringify({ id, ok: true, result }));
  });`;
  const runtime = createNodeLoopTransport({ command: 'node', args: ['-e', child] });
  try {
    await runtime.invoke('__unikit_capabilities');
    const [, next] = await Promise.all([
      assert.rejects(async () => runtime.invoke('large', '가'.repeat(180)), {
        code: 'payload.too_large',
      }),
      runtime.invoke('next'),
    ]);
    assert.equal(next, 42);
  } finally {
    runtime.dispose();
  }
});

void test('legacy NDJSON allows large replies without failing adjacent calls', async () => {
  const child = `require('node:readline').createInterface({input:process.stdin}).on('line', line => {
    const {id, command} = JSON.parse(line);
    const result = command === 'large' ? 'x'.repeat(16 * 1024 * 1024) : 42;
    console.log(JSON.stringify({ id, ok: true, result }));
  });`;
  const runtime = createNodeLoopTransport({ command: 'node', args: ['-e', child] });
  try {
    const [large, next] = await Promise.all([runtime.invoke('large'), runtime.invoke('next')]);
    assert.equal(typeof large === 'string' && large.length, 16 * 1024 * 1024);
    assert.equal(next, 42);
  } finally {
    runtime.dispose();
  }
});

void test('mixed reader rejects invalid lengths from the header alone', () => {
  for (const length of [0, 7, 1024 * 1024 + 9, 0xffffffff]) {
    const header = Buffer.alloc(9);
    header.writeUInt32LE(length, 5);
    assert.throws(() => mixedFrameReader(() => assert.fail())(header, 0), {
      code: 'invoke.malformed',
    });
  }
});
