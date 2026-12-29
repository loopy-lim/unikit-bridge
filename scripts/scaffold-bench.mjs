import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { channel } from 'node:diagnostics_channel';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { cpus, platform } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runQuickStart } from './quick-start.mjs';
import { scaffoldNativeArtifactPath } from './onboarding-receipt.mjs';

const self = fileURLToPath(import.meta.url);
const modes = ['node', 'ndjson', 'bun'];
const rounds = 5;
function percentiles(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const at = (p) => sorted[Math.ceil(sorted.length * p) - 1];
  return { samples: sorted.length, p50Ms: at(0.5), p95Ms: at(0.95), p99Ms: at(0.99) };
}

async function measure(mode, entry) {
  const started = performance.now();
  const { add, echo, unikit } = await import(pathToFileURL(entry).href);
  try {
    const answer = await add(20, 22);
    const firstCallMs = performance.now() - started;
    assert.equal(answer, 42);
    const results = [];
    for (const [width, bytes] of [
      ...[1, 10, 100, 1000].map((n) => [n, 0]),
      ...[1024, 65536, 1048576].map((n) => [1, n]),
    ]) {
      const chunkBytes = Math.min(bytes, 65536);
      const chunks = bytes ? bytes / chunkBytes : 1;
      const payload = bytes ? 'a'.repeat(chunkBytes - 6) : '';
      const times = [];
      const samples = bytes ? 100 : 1100;
      const before = process.memoryUsage();
      let peakRss = before.rss;
      for (let sample = -10; sample < samples; sample++) {
        const messages = bytes
          ? Array.from(
              { length: chunks },
              (_, i) => payload + String(sample + 2000) + String(10 + i),
            )
          : [];
        const start = performance.now();
        let result;
        if (bytes) {
          result = [];
          for (const message of messages) result.push((await echo({ message })).message);
        } else
          result =
            width === 1
              ? await add(sample, 22)
              : await Promise.all(Array.from({ length: width }, (_, i) => add(sample, i)));
        const elapsed = performance.now() - start;
        if (bytes) assert.deepEqual(result, messages);
        else if (width === 1) assert.equal(result, sample + 22);
        else {
          assert.equal(result.length, width);
          for (let i = 0; i < width; i++) assert.equal(result[i], sample + i);
        }
        if (sample >= 0) times.push(elapsed);
        peakRss = Math.max(peakRss, process.memoryUsage().rss);
      }
      results.push({
        width,
        bytes,
        chunkBytes,
        ...percentiles(times.slice(0, 100)),
        calls: width * 100 * chunks,
        steady: bytes ? undefined : { ...percentiles(times.slice(100)), calls: width * 1000 },
        peakClientRss: peakRss,
        clientRssBefore: before.rss,
      });
    }
    return { mode, runtime: process.versions.bun ?? process.version, firstCallMs, results };
  } finally {
    unikit.dispose();
  }
}

async function verifyWire(mode, entry) {
  const children = channel('child_process');
  let binaryGroups = 0;
  let jsonGroups = 0;
  let requestBytes = 0;
  const singles = [];
  const observe = ({ process: child }) =>
    child.once('spawn', () => {
      const write = child.stdin.write.bind(child.stdin);
      child.stdin.write = (data, ...args) => {
        if (Buffer.isBuffer(data) && data[0] === 0 && data.readUInt16LE(1) === 10) {
          binaryGroups++;
          requestBytes += data.byteLength;
        } else if (Buffer.isBuffer(data) && data[0] === 0 && data.readUInt16LE(1) === 1) {
          singles.push('frame');
        } else if (typeof data === 'string' && data.includes('__unikit_batch_settled')) {
          jsonGroups++;
          requestBytes += Buffer.byteLength(data);
        } else if (typeof data === 'string' && JSON.parse(data).command === 'add') {
          singles.push('ndjson');
        }
        return write(data, ...args);
      };
    });
  children.subscribe(observe);
  try {
    const { add, unikit } = await import(pathToFileURL(entry).href);
    try {
      await unikit.ready();
      assert.deepEqual(
        await Promise.all(Array.from({ length: 10 }, (_, i) => add(i, 10))),
        Array.from({ length: 10 }, (_, i) => i + 10),
      );
      assert.deepEqual([binaryGroups, jsonGroups], mode === 'node' ? [1, 0] : [0, 1]);
      const firstGroup = { binaryGroups, jsonGroups, requestBytes };
      for (let i = 0; i < 4; i++) assert.equal(await add(i, 1), i + 1);
      assert.deepEqual(
        singles,
        mode === 'node' ? ['frame', 'frame', 'ndjson', 'ndjson'] : Array(4).fill('ndjson'),
      );
      for (let i = 0; i < 2; i++) {
        assert.deepEqual(
          await Promise.all(Array.from({ length: 10 }, (_, k) => add(k, 10))),
          Array.from({ length: 10 }, (_, k) => k + 10),
        );
      }
      assert.deepEqual([binaryGroups, jsonGroups], mode === 'node' ? [2, 1] : [0, 3]);
      return { ...firstGroup, singles, resumedBinary: binaryGroups > 1 };
    } finally {
      unikit.dispose();
    }
  } finally {
    children.unsubscribe(observe);
  }
}

function prepare(host) {
  const receipt = runQuickStart({ host, manager: 'bun', cold: true, clean: false, measure: false });
  const { projectDir: cwd, cache, ok, producerStable } = JSON.parse(readFileSync(receipt, 'utf8'));
  assert.ok(ok && producerStable);
  const binary = join(
    cache.cargoTargetDir,
    scaffoldNativeArtifactPath(host).replace('debug/', 'release/'),
  );
  execFileSync('cargo', ['build', '--release', '--locked'], {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, CARGO_TARGET_DIR: cache.cargoTargetDir },
  });
  const dir = join(cwd, 'src/generated');
  if (host === 'node') {
    const source = readFileSync(join(dir, 'node.ts'), 'utf8');
    const json = source.replace(/^  frameInputs: .*$/m, '');
    assert.notEqual(json, source);
    writeFileSync(join(dir, 'ndjson.ts'), json);
    execFileSync(
      'bun',
      ['build', 'node.ts', 'ndjson.ts', '--target=node', '--packages=external', '--outdir=.'],
      { cwd: dir },
    );
  }
  return { receipt, dir, binary, binaryBytes: statSync(binary).size };
}

function benchmark() {
  const node = prepare('node');
  const bun = prepare('bun');
  const report = { cpu: cpus()[0].model, platform: platform(), node, bun, wire: {}, rounds: [] };
  const output = join(dirname(node.receipt), `scaffold-${Date.now()}.json`);
  function run(mode, task) {
    const isBun = mode === 'bun';
    const { dir, binary } = isBun ? bun : node;
    const entry = join(dir, isBun ? 'bun.ts' : `${mode}.js`);
    const result = execFileSync(isBun ? 'bun' : process.execPath, [self, task, mode, entry], {
      encoding: 'utf8',
      timeout: 120000,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        [isBun ? 'UNIKIT_BUN_LIBRARY' : 'UNIKIT_NODE_BINARY']: binary,
      },
    });
    return JSON.parse(result);
  }
  for (const mode of ['node', 'ndjson']) report.wire[mode] = run(mode, 'verify');
  for (let round = 0; round < rounds; round++) {
    for (let i = 0; i < modes.length; i++)
      report.rounds.push({ round, ...run(modes[(i + round) % modes.length], 'measure') });
  }
  writeFileSync(output, JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(`Verified scaffold benchmark: ${output}`);
}

const [task, mode, entry] = process.argv.slice(2);
if (!task) benchmark();
else {
  assert.ok(modes.includes(mode));
  console.log(JSON.stringify(await (task === 'verify' ? verifyWire : measure)(mode, entry)));
}
