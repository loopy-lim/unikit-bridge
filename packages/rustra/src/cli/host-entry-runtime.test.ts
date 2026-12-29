import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateBunEntryTs, generateNodeEntryTs } from './init-entries.js';
import ts from 'typescript';
import { universalEntries } from './universal-entry.js';
import type { PackageSchema } from './schema.js';
import { generateCommandsTs, generateFrameCodecsTs, generateFrameRegistryTs } from './generate.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

function project() {
  const root = mkdtempSync(join(tmpdir(), 'unikit-host-entry-'));
  mkdirSync(join(root, 'generated'));
  mkdirSync(join(root, 'target/debug'), { recursive: true });
  symlinkSync(join(repoRoot, 'node_modules'), join(root, 'node_modules'));
  writeFileSync(join(root, 'package.json'), '{"type":"module"}');
  writeFileSync(join(root, 'generated/commands.js'), 'export {};');
  writeFileSync(
    join(root, 'generated/contract.js'),
    "export const GENERATED_CONTRACT_HASH='valid-contract'; export const SCHEMA_VERSION=1;",
  );
  return root;
}

test('the universal entry loads only the selected platform and Metro has its own entry', () => {
  const root = project();
  try {
    const target = { targetDirectoryUrl: '../target/', targetName: 'test' };
    const entries = universalEntries(
      { appRoot: root, node: target, bun: target, tauri: true },
      true,
    );
    assert.equal(entries.get('index.native.ts'), "export * from './react-native.js';\n");
    writeFileSync(join(root, 'generated/index.js'), compileEntry(entries.get('index.ts')!));
    for (const host of ['node', 'bun', 'tauri']) {
      writeFileSync(
        join(root, `generated/${host}.js`),
        `if(globalThis.selected) throw Error('multiple bootstraps'); export const unikit=globalThis.selected='${host}';`,
      );
    }
    for (const [host, setup] of [
      ['node', ''],
      ['bun', 'globalThis.Bun = {};'],
      ['tauri', 'globalThis.__TAURI__ = {}; globalThis.Bun = {};'],
    ]) {
      const result = spawnSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `${setup} const {unikit} = await import('./generated/index.js'); console.log(unikit);`,
        ],
        { cwd: root, encoding: 'utf8' },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), host);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('generated Node commands use correlated Frame groups only on a verified mixed runtime', () => {
  const int = { type: 'integer', format: 'int32' };
  const schema: PackageSchema = {
    packageId: 'node.test',
    fieldOrder: 'declaration',
    commands: [
      {
        name: 'add',
        commandId: 1,
        functionArgs: 2,
        inputType: 'Pair',
        outputType: 'Int',
        inputSchema: { type: 'array', items: [int, int], minItems: 2, maxItems: 2 },
        outputSchema: int,
      },
      {
        name: 'total',
        commandId: 2,
        functionArgs: 2,
        inputType: 'Pair',
        outputType: 'Sum',
        inputSchema: { type: 'array', items: [int, int], minItems: 2, maxItems: 2 },
        outputSchema: { type: 'object', properties: { sum: int }, required: ['sum'] },
      },
    ],
  };
  const root = project();
  try {
    const target = { targetDirectoryUrl: '../target/', targetName: 'mixed', persistent: true };
    const entry = generateNodeEntryTs(target, { schema });
    assert.match(entry, /frameCodecs: frameRegistry/);
    assert.doesNotMatch(
      generateNodeEntryTs({ ...target, persistent: false }, { schema }),
      /frameCodecs/,
    );
    assert.doesNotMatch(
      generateNodeEntryTs(target, { schema: { ...schema, fieldOrder: undefined } }),
      /frameCodecs/,
    );
    for (const outputSchema of [
      { type: 'integer', format: 'int64' },
      { type: 'number', format: 'double' },
      { type: 'object', properties: { optional: int } },
    ]) {
      const commands = schema.commands.map((command) => ({ ...command, outputSchema }));
      assert.doesNotMatch(
        generateNodeEntryTs(target, { schema: { ...schema, commands } }),
        /frameCodecs/,
      );
    }
    for (const [file, source] of Object.entries({
      node: generateNodeEntryTs(target, { schema, events: true }),
      commands: generateCommandsTs(schema),
      'frame-codecs': generateFrameCodecsTs(schema),
      'frame-registry': generateFrameRegistryTs(schema),
    }))
      writeFileSync(join(root, 'generated', `${file}.js`), compileEntry(source));
    const script = String.raw`
      let input = Buffer.alloc(0);
      let calls = 0;
      const events = [];
      const groups = [];
      const json = value => Buffer.from(JSON.stringify(value) + '\n');
      process.stdin.on('data', chunk => {
        input = Buffer.concat([input, chunk]);
        while (input.length) {
          if (input[0] !== 0) {
            const end = input.indexOf(10);
            if (end < 0) return;
            const { id, command, args } = JSON.parse(input.subarray(0, end));
            input = input.subarray(end + 1);
            let result;
            if (command === '__unikit_contract') result = process.env.TEST_FRAME === 'wrong-contract' ? 'stale' : 'valid-contract';
            else if (command === '__unikit_capabilities') result = { events: 'polling', autoBatch: 'settled-v1', frame: process.env.TEST_FRAME };
            else if (command === '__drainEvents') { process.stdout.write(json({ id, ok: true, events: events.splice(0) })); continue; }
            else if (command === '__observed') result = { groups, calls };
            else if (command === '__unikit_batch_settled') {
              calls += args.length;
              result = args.map(entry => ({id:entry.id, ok:true, result:['ndjson', entry.args]}));
            }
            else if (command === 'add') { calls++; result = ['ndjson', args]; }
            else throw Error(command);
            process.stdout.write(json({ id, ok: true, result }));
            continue;
          }
          if (input.length < 3) return;
          const count = input.readUInt16LE(1);
          if (input.length < 3 + count * 12) return;
          groups.push(count);
          const replies = [];
          for (let i = 0, at = 3; i < count; i++, at += 12) {
            const id = input.readUInt32LE(at);
            if (input.readUInt32LE(at + 4) !== 4 || ![1, 2].includes(input.readUInt16LE(at + 8))) throw Error('not an arithmetic frame');
            const sum = input[at + 10] + input[at + 11];
            calls++;
            if (sum === 0) {
              replies.push(json({ id, ok: false, error: JSON.stringify({ code: 'app.zero', message: 'zero', retryable: true }) }));
              continue;
            }
            const reply = Buffer.alloc(sum === 124 ? 19 : 18);
            reply.writeUInt32LE(id, 1);
            reply.writeUInt32LE(reply.length - 9, 5);
            reply[9] = sum === 122 ? 2 : 1;
            reply[17] = sum === 126 ? 128 : sum;
            if (sum === 124) reply[18] = 128;
            events.push({ name: 'sum', payload: sum / 2 });
            replies.push(reply);
          }
          input = input.subarray(3 + count * 12);
          process.stdout.write(Buffer.concat(replies));
        }
      });
    `;
    const runtime = join(root, 'target/debug/mixed');
    writeFileSync(runtime, `#!${process.execPath}\n${script}`);
    chmodSync(runtime, 0o755);
    const consumer = String.raw`
      import assert from 'node:assert/strict';
      import { unikit, add, total, subscribeEvent } from './generated/node.js';
      try {
        if (process.env.TEST_FRAME === 'wrong-contract') {
          await assert.rejects(unikit.ready(), { code: 'contract.mismatch' });
        } else if (process.env.TEST_FRAME !== 'mixed-v1') {
          const engine = await unikit.ready();
          assert.deepEqual(await add(20, 22), ['ndjson', [20, 22]]);
          assert.deepEqual(await engine.invoke('__observed'), { groups: [], calls: 1 });
        } else {
          const engine = await unikit.ready();
          const results = await Promise.allSettled([add(20, 22), add(0, 0), add(1, 2)]);
          assert.equal(results[0].value, 42);
          assert.equal(results[1].reason.code, 'app.zero');
          assert.equal(results[1].reason.retryable, true);
          assert.equal(results[2].value, 3);
          assert.deepEqual(await add(1.5, 2), ['ndjson', [1.5, 2]]);
          assert.deepEqual(await engine.invoke('__observed'), { groups: [3], calls: 4 });
          const seen = [];
          subscribeEvent('sum', value => seen.push(value));
          const deadline = Date.now() + 1000;
          while (seen.length < 2 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
          assert.deepEqual(seen, [42, 3]);
          const group = Array.from({ length: 257 }, () => add(1, 2));
          assert.deepEqual(await Promise.all(group), Array(257).fill(3));
          assert.deepEqual(await engine.invoke('__observed'), { groups: [3, 256, 1], calls: 261 });
          const malformed = await Promise.allSettled([add(63, 0), add(62, 0), add(61, 0), add(20, 22)]);
          for (const failure of malformed.slice(0, 3)) assert.equal(failure.reason.code, 'invoke.malformed');
          assert.equal(malformed[3].value, 42);
          assert.deepEqual(await engine.invoke('__observed'), { groups: [3, 256, 1, 4], calls: 265 });
          assert.equal(await add(1, 2), 3);
          assert.equal(await add(3, 4), 7);
          assert.deepEqual(await add(5, 6), ['ndjson', [5, 6]]);
          assert.deepEqual(await Promise.all([add(7, 8), add(9, 10)]), [['ndjson', [7, 8]], ['ndjson', [9, 10]]]);
          assert.deepEqual(await Promise.all([add(7, 8), add(9, 10)]), [15, 19]);
          assert.deepEqual(await engine.invoke('__observed'), { groups: [3, 256, 1, 4, 1, 1, 2], calls: 272 });
          const [bad, good] = await Promise.allSettled([total(62, 0), total(20, 22)]);
          assert.equal(bad.reason.code, 'invoke.malformed');
          assert.deepEqual(good.value, { sum: 42 });
        }
      } finally { unikit.dispose(); }
    `;
    for (const marker of ['mixed-v1', 'unknown', 'wrong-contract']) {
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', consumer], {
        cwd: root,
        encoding: 'utf8',
        timeout: 4000,
        env: { ...process.env, TEST_FRAME: marker },
      });
      assert.equal(result.status, 0, result.stderr || String(result.error));
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the generated Node event entry invokes and subscribes on one persistent runtime', () => {
  const root = project();
  const runtime = join(root, 'target/debug/event-host');
  const script = String.raw`
    import readline from 'node:readline';
    let count = 0;
    const events = [];
    const respond = (request) => {
      const { id, command } = request;
      let body;
      if (command === '__unikit_contract') body = { result: 'valid-contract' };
      else if (command === '__unikit_capabilities') body = { result: { events: 'polling' } };
      else if (command === '__drainEvents') body = { events: events.splice(0) };
      else { events.push({ name: 'tick', payload: ++count }); body = { result: count }; }
      return JSON.stringify({ id, ok: true, ...body });
    };
    if (process.argv[2] === 'invoke') {
      let input = '';
      process.stdin.on('data', chunk => input += chunk);
      process.stdin.on('end', () => console.log(respond(JSON.parse(input))));
    } else {
      readline.createInterface({ input: process.stdin }).on('line', line => console.log(respond(JSON.parse(line))));
    }
  `;
  writeFileSync(runtime, `#!${process.execPath}\n${script}`);
  chmodSync(runtime, 0o755);
  writeFileSync(
    join(root, 'generated/node.js'),
    compileEntry(
      generateNodeEntryTs(
        { targetDirectoryUrl: '../target/', targetName: 'event-host' },
        { events: true },
      ),
    ),
  );
  const consumer = String.raw`
    import assert from 'node:assert/strict';
    const sets = [];
    const OriginalSet = globalThis.Set;
    globalThis.Set = class extends OriginalSet { constructor(...args) { super(...args); sets.push(this); } };
    const { unikit, events, subscribeEvent } = await import('./generated/node.js');
    globalThis.Set = OriginalSet;
    const seen = [];
    try {
      const unsubscribe = subscribeEvent('tick', payload => seen.push(payload));
      const facadeSubscriptions = sets.find(set => set.has(unsubscribe));
      assert.equal(facadeSubscriptions.size, 1);
      const engine = await unikit.ready();
      assert.equal(await engine.invoke('emit'), 1);
      assert.equal(await engine.invoke('emit'), 2);
      const deadline = Date.now() + 1000;
      while (seen.length < 2 && Date.now() < deadline) await new Promise(r => setTimeout(r, 1));
      assert.deepEqual(seen, [1, 2]);
      unikit.dispose();
      assert.equal(facadeSubscriptions.size, 0, 'bootstrap disposal releases facade callback closures');
    } finally { events.dispose(); unikit.dispose(); }
  `;
  try {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', consumer], {
      cwd: root,
      encoding: 'utf8',
      timeout: 4000,
    });
    assert.equal(result.status, 0, result.stderr || String(result.error));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('an opted-in generated Node CRUD client preserves records across create, read, update and delete', () => {
  const build = spawnSync(
    'cargo',
    ['build', '-p', 'unikit-crud-example', '--bin', 'unikit-crud-example'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: 120_000,
    },
  );
  assert.equal(build.status, 0, build.stderr || String(build.error));
  const root = project();
  const config = JSON.parse(readFileSync(join(repoRoot, 'examples/crud/unikit.json'), 'utf8'));
  const entry = generateNodeEntryTs({
    targetDirectoryUrl: '../target/',
    targetName: 'unikit-crud-example',
    ...config.node,
  });
  symlinkSync(
    join(repoRoot, 'target/debug/unikit-crud-example'),
    join(root, 'target/debug/unikit-crud-example'),
  );
  for (const file of ['commands', 'contract']) {
    writeFileSync(
      join(root, 'generated', `${file}.js`),
      compileEntry(readFileSync(join(repoRoot, 'examples/crud/generated', `${file}.ts`), 'utf8')),
    );
  }
  writeFileSync(join(root, 'generated/node.js'), compileEntry(entry));
  const consumer = String.raw`
    import assert from 'node:assert/strict';
    import { createItem, getItem, updateItem, deleteItem, listItems, unikit } from './generated/node.js';
    try {
      const created = await createItem({name:'retained',value:7});
      const id = created.item.id;
      assert.deepEqual((await getItem({id})).item, created.item);
      assert.equal((await updateItem({id,name:'updated',value:9})).item.value, 9);
      const other = await createItem({name:'below the filter',value:0});
      assert.equal((await listItems({minValue:8})).items.length, 1);
      assert.equal((await deleteItem({id})).deleted, true);
      assert.equal((await getItem({id})).item, null);
      assert.equal((await deleteItem({id:other.item.id})).deleted, true);
    } finally { unikit.dispose(); }
  `;
  try {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', consumer], {
      cwd: root,
      encoding: 'utf8',
      timeout: 5_000,
    });
    assert.equal(result.status, 0, result.stderr || String(result.error));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the generated Bun event entry binds subscribers to the compatible selected library', () => {
  const root = project();
  try {
    const target = join(root, 'native-target');
    const build = spawnSync(
      'cargo',
      ['build', '--locked', '-p', 'unikit-calculator-example', '--lib'],
      {
        cwd: repoRoot,
        env: { ...process.env, CARGO_TARGET_DIR: target },
        encoding: 'utf8',
        timeout: 120_000,
      },
    );
    assert.equal(build.status, 0, build.stderr || String(build.error));
    const extension =
      process.platform === 'darwin' ? 'dylib' : process.platform === 'win32' ? 'dll' : 'so';
    const library = `${process.platform === 'win32' ? '' : 'lib'}unikit_calculator_example.${extension}`;
    symlinkSync(join(target, 'debug', library), join(root, 'target/debug', library));
    mkdirSync(join(root, 'target/release'));
    writeFileSync(join(root, 'target/release', library), 'incompatible native library');
    writeFileSync(
      join(root, 'generated/contract.js'),
      "export const GENERATED_CONTRACT_HASH=''; export const SCHEMA_VERSION=1;",
    );
    const entry = generateBunEntryTs(
      { targetDirectoryUrl: '../target/', targetName: 'unikit_calculator_example' },
      { events: true },
    ).replaceAll("contractVerification: 'strict'", "contractVerification: 'off'");
    writeFileSync(join(root, 'generated/bun.js'), compileEntry(entry));
    writeFileSync(
      join(root, 'generated/frame-registry.js'),
      'export const frameRegistry = new Map([["emitDemo", {commandId: 11, encode: () => Uint8Array.of(11,0,0,0).buffer, decode: () => ({ok:true,result:{emitted:1}})}]]);',
    );
    const consumer = String.raw`
    import assert from 'node:assert/strict';
    import { unikit, events, subscribeEvent } from './generated/bun.js';
    const seen = [];
    try {
      subscribeEvent('demo.done', payload => seen.push(payload));
      await (await unikit.ready()).invoke('emitDemo');
      assert.deepEqual(seen, [{ emitted: 1 }]);
    } finally { events.dispose(); unikit.dispose(); }
  `;
    const result = spawnSync('bun', ['-e', consumer], {
      cwd: root,
      encoding: 'utf8',
      timeout: 4000,
    });
    assert.equal(result.status, 0, result.stderr || String(result.error));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the generated Node streaming entry receives background events from its invoked runtime', () => {
  const build = spawnSync(
    'cargo',
    ['build', '-p', 'unikit-streaming-example', '--bin', 'unikit-streaming-invoke'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: 120_000,
    },
  );
  assert.equal(build.status, 0, build.stderr || String(build.error));
  const root = project();
  const entry = generateNodeEntryTs(
    {
      targetDirectoryUrl: '../target/',
      targetName: 'unikit-streaming-invoke',
      args: ['--serve'],
    },
    { events: true },
  );
  symlinkSync(
    join(repoRoot, 'target/debug/unikit-streaming-invoke'),
    join(root, 'target/debug/unikit-streaming-invoke'),
  );
  for (const file of ['commands', 'contract', 'events']) {
    writeFileSync(
      join(root, 'generated', `${file}.js`),
      compileEntry(
        readFileSync(join(repoRoot, 'examples/streaming/generated', `${file}.ts`), 'utf8'),
      ),
    );
  }
  writeFileSync(join(root, 'generated/node.js'), compileEntry(entry));
  const consumer = String.raw`
    import assert from 'node:assert/strict';
    import {startJob, subscribeEvent, unikit} from './generated/node.js';
    import {onUnikitEvent} from './generated/events.js';
    const ticks = [];
    const done = [];
    try {
      onUnikitEvent(subscribeEvent, 'progress.tick', payload => ticks.push(payload.step));
      onUnikitEvent(subscribeEvent, 'job.done', payload => done.push(payload));
      assert.equal((await startJob({jobId:'generated',totalSteps:3,stepDelayMs:0})).accepted, true);
      const deadline = Date.now() + 2000;
      while (!done.length && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 1));
      assert.deepEqual(ticks, [1,2,3]);
      assert.deepEqual(done, [{jobId:'generated',steps:3}]);
    } finally { unikit.dispose(); }
  `;
  try {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', consumer], {
      cwd: root,
      encoding: 'utf8',
      timeout: 4_000,
    });
    assert.equal(result.status, 0, result.stderr || String(result.error));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

function compileEntry(source: string) {
  return ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
}
