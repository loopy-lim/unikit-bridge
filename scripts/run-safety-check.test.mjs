import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

for (const { code, logFails } of [
  { code: 0, logFails: false },
  { code: 7, logFails: false },
  { code: 0, logFails: true },
  { code: 7, logFails: true },
]) {
  test(`safety receipt: command exit ${code}, log failure ${logFails}`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'unikit-safety-'));
    try {
      if (logFails) mkdirSync(join(dir, 'probe.log'));
      const result = spawnSync(
        'bash',
        [
          fileURLToPath(new URL('./run-safety-check.sh', import.meta.url)),
          'probe',
          'sh',
          '-c',
          'echo output; echo diagnostic >&2; exit "$1"',
          'probe',
          String(code),
        ],
        {
          env: { ...process.env, SAFETY_LOG_DIR: dir },
          encoding: 'utf8',
          cwd: tmpdir(),
        },
      );
      if (logFails && code === 0) assert.ok(result.status > 0, result.stderr);
      else assert.equal(result.status, code, result.stderr);
      if (!logFails) {
        const log = readFileSync(join(dir, 'probe.log'), 'utf8');
        assert.match(log, /output/);
        assert.match(log, /diagnostic/);
      }
      assert.equal(readFileSync(join(dir, 'probe.exit-code'), 'utf8').trim(), String(result.status));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
