import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { sha256 } from './hash.js';
import { cliVersion } from './cli-runtime.js';
import {
  collectDoctorReport,
  collectDoctorReportAsync,
  doctorExitCode,
  formatDoctorJson,
  formatDoctorText,
  isVersionAtLeast,
  parseDoctorArgs,
  parseRustVersion,
  REGISTRY_CHECK_ID,
  type DoctorAsyncRunner,
  type DoctorCheck,
  type DoctorCommandResult,
  type DoctorFetcher,
  type DoctorMatrixRow,
  type DoctorOptions,
  type DoctorRunner,
} from './doctor.js';
import { PANIC_STRATEGY_CHECK_ID } from './doctor-cargo-profile.js';

function makeRunner(results: Record<string, DoctorCommandResult>): DoctorRunner {
  return (command, args) =>
    results[[command, ...args].join(' ')] ?? {
      ok: false,
      stdout: '',
      stderr: `${command} not configured in test runner`,
    };
}

function withConfig(config: Record<string, unknown>, callback: (path: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'unikit-doctor-'));
  const path = join(root, 'unikit.json');
  writeFileSync(path, `${JSON.stringify(config)}\n`);
  try {
    callback(path);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function options(configPath: string, platform: NodeJS.Platform = 'linux'): DoctorOptions {
  return { configPath, strict: false, platform, env: {} };
}

/** NDK 경로가 환경 변수로 주입된 options — rn.android.ndk 를 통과시키기 위한 fixture. */
function optionsWithNdk(configPath: string, ndkHome: string): DoctorOptions {
  return { configPath, strict: false, platform: 'linux', env: { ANDROID_NDK_HOME: ndkHome } };
}

test('Rust 1.88 satisfies the MSRV and Rust 1.87 fails', () => {
  assert.deepEqual(parseRustVersion('rustc 1.88.0 (abc)'), [1, 88, 0]);
  assert.equal(isVersionAtLeast([1, 88, 0], [1, 88, 0]), true);
  assert.equal(isVersionAtLeast([1, 87, 9], [1, 88, 0]), false);
  assert.equal(parseRustVersion('unknown'), null);
});

test('doctor requires Rust 1.92 for Tauri but keeps the core on 1.88', () => {
  for (const [host, rust, status] of [
    [{ node: {} }, '1.88.0', 'pass'],
    [{ tauri: {} }, '1.91.1', 'fail'],
    [{ node: {}, tauri: {} }, '1.92.0', 'pass'],
  ] as const) {
    withConfig({ schema: './generated/schema.json', output: './generated', ...host }, (path) => {
      const report = collectDoctorReport(options(path, 'darwin'), (command) => ({
        ok: true,
        stdout: command === 'rustc' ? `rustc ${rust}` : '',
        stderr: '',
      }));
      const check = report.checks.find((entry) => entry.id === 'rustc.msrv');
      assert.equal(check?.status, status);
      if (status === 'fail') {
        assert.equal(check?.required, true);
        assert.match(check.summary, /1\.92/);
        assert.ok(check.fix?.includes('rustup toolchain install 1.92.0'));
      }
    });
  }
});

test('strict mode promotes warnings to a failing exit code', () => {
  const report = {
    schemaVersion: 1 as const,
    checks: [{ id: 'optional', status: 'warn' as const, required: false, summary: 'warn' }],
  };
  assert.equal(doctorExitCode(report, false), 0);
  assert.equal(doctorExitCode(report, true), 1);
});

test('non-required failures do not fail the doctor command', () => {
  const report = {
    schemaVersion: 1 as const,
    checks: [{ id: 'optional', status: 'fail' as const, required: false, summary: 'optional' }],
  };
  assert.equal(doctorExitCode(report, false), 0);
  assert.equal(doctorExitCode(report, true), 0);
});

test('doctor probes identical native commands once per report', () => {
  withConfig(
    {
      schema: './generated/schema.json',
      output: './generated',
      reactNative: {},
      tauri: {},
    },
    (path) => {
      const calls: string[] = [];
      const runner: DoctorRunner = (command, args) => {
        calls.push([command, ...args].join(' '));
        return { ok: true, stdout: command === 'rustc' ? 'rustc 1.88.0' : '', stderr: '' };
      };
      collectDoctorReport(options(path, 'darwin'), runner);
      assert.equal(calls.filter((call) => call === 'xcodebuild -version').length, 1);
    },
  );
});

test('async doctor prefetches independent probes concurrently', async () => {
  const root = mkdtempSync(join(tmpdir(), 'unikit-doctor-async-'));
  const path = join(root, 'unikit.json');
  writeFileSync(
    path,
    `${JSON.stringify({
      schema: './generated/schema.json',
      output: './generated',
      reactNative: {},
      tauri: {},
    })}\n`,
  );
  let active = 0;
  let maximumActive = 0;
  const calls: string[] = [];
  try {
    // fetchImpl 미주입 시 이 테스트가 실제 네트워크(registry 프리브)에 닿는다 — 밀폐 유지.
    await collectDoctorReportAsync(
      { ...options(path, 'darwin'), fetchImpl: rejectingFetch() },
      async (command, args) => {
        calls.push([command, ...args].join(' '));
        active++;
        maximumActive = Math.max(maximumActive, active);
        await Promise.resolve();
        active--;
        return { ok: true, stdout: command === 'rustc' ? 'rustc 1.88.0' : '', stderr: '' };
      },
    );
    assert.ok(maximumActive > 1);
    assert.equal(calls.filter((call) => call === 'xcodebuild -version').length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Node/Bun-only config does not require RN platform tools', () => {
  withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
    const report = collectDoctorReport(
      options(path),
      makeRunner({
        'rustc --version': { ok: true, stdout: 'rustc 1.88.0 (abc)', stderr: '' },
        'cargo --version': { ok: true, stdout: 'cargo 1.88.0', stderr: '' },
        'node --version': { ok: true, stdout: 'v20.0.0', stderr: '' },
        'cargo metadata --format-version 1 --no-deps --manifest-path': {
          ok: false,
          stdout: '',
          stderr: 'test runner does not match path suffix',
        },
      }),
    );

    assert.ok(!report.checks.some((check) => check.id.startsWith('rn.')));
    assert.ok(
      !report.checks.some((check) => check.status === 'fail' && check.id.startsWith('rn.')),
    );
  });
});

function panicStrategyCheck(
  configPath: string,
  cargoToml?: string | Buffer,
  workspaceRoot?: string,
  extraResults: Record<string, DoctorCommandResult> = {},
) {
  const manifestPath = join(dirname(configPath), 'Cargo.toml');
  if (cargoToml) writeFileSync(manifestPath, cargoToml);
  const results: Record<string, DoctorCommandResult> = {
    'rustc --version': { ok: true, stdout: 'rustc 1.88.0 (abc)', stderr: '' },
    'cargo --version': { ok: true, stdout: 'cargo 1.88.0', stderr: '' },
    'node --version': { ok: true, stdout: 'v22.0.0', stderr: '' },
  };
  if (workspaceRoot)
    results[`cargo metadata --format-version 1 --no-deps --manifest-path ${manifestPath}`] = {
      ok: true,
      stdout: JSON.stringify({
        workspace_root: workspaceRoot,
        packages: [{ name: 'core', manifest_path: manifestPath, targets: [] }],
      }),
      stderr: '',
    };
  const report = collectDoctorReport(
    options(configPath),
    makeRunner({ ...results, ...extraResults }),
  );
  return report.checks.find((check) => check.id === PANIC_STRATEGY_CHECK_ID);
}

test('doctor warns with a fix when a Cargo profile sets panic = "abort"', () => {
  withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
    const check = panicStrategyCheck(
      path,
      '[workspace]\nmembers = ["crates/core"]\n\n[profile.release]\npanic = "abort"\n',
      dirname(path),
    );
    assert.ok(check);
    assert.equal(check.status, 'warn');
    assert.equal(check.required, false);
    assert.match(check.summary, /\[profile\.release\]/);
    assert.match(check.detail ?? '', /safety-contract\.md S1/);
    assert.deepEqual(check.fix, [
      `Remove panic = "abort" from [profile.release] in ${join(dirname(path), 'Cargo.toml')}`,
    ]);
  });
});

test('doctor passes the panic strategy check when no profile opts into abort', () => {
  withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
    const check = panicStrategyCheck(
      path,
      '[package]\nname = "core"\n\n[profile.release]\nlto = true\n',
      dirname(path),
    );
    assert.ok(check);
    assert.equal(check.status, 'pass');
    assert.match(check.detail ?? '', /final host binary/);
  });
});

test('doctor inspects a workspace-root manifest once when it is also the package manifest', () => {
  withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
    const root = dirname(path);
    const check = panicStrategyCheck(
      path,
      '[workspace]\nmembers = ["crates/core"]\n\n[profile.release]\npanic = "abort"\n',
      root,
    );
    assert.ok(check);
    assert.equal(check.status, 'warn');
    assert.deepEqual(check.fix, [
      `Remove panic = "abort" from [profile.release] in ${join(root, 'Cargo.toml')}`,
    ]);
  });
});

test('doctor reports an unparseable manifest as uninspected instead of passing', () => {
  withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
    const check = panicStrategyCheck(
      path,
      '[package]\nname = "core"\n\n[profile.release]\npanic = "abort"\n\n[unterminated\n',
    );
    assert.ok(check);
    assert.equal(check.status, 'warn');
    assert.match(check.summary, /^Could not inspect .* for panic = "abort"$/);
    assert.match(check.detail ?? '', /TOML parse failed/);
  });
});

test('doctor keeps inspecting manifests that carry integers beyond Number precision', () => {
  withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
    const check = panicStrategyCheck(
      path,
      '[package]\nname = "core"\nbig = 9007199254740993\n\n[profile.release]\npanic = "abort"\n',
    );
    assert.ok(check);
    assert.equal(check.status, 'warn');
    assert.match(check.summary, /set panic = "abort"$/);
  });
});

test('doctor rejects a manifest that is not valid UTF-8', () => {
  withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
    const check = panicStrategyCheck(
      path,
      Buffer.concat([
        Buffer.from('[package]\nname = "core"\nodd = "'),
        Buffer.from([0xff]),
        Buffer.from('"\n'),
      ]),
    );
    assert.ok(check);
    assert.equal(check.status, 'warn');
    assert.match(check.detail ?? '', /not valid UTF-8/);
  });
});

test('doctor reports an uninspected workspace root next to an aborting member manifest', () => {
  withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
    const root = dirname(path);
    mkdirSync(join(root, 'ws', 'Cargo.toml'), { recursive: true });
    const check = panicStrategyCheck(
      path,
      '[package]\nname = "core"\n\n[profile.release]\npanic = "abort"\n',
      join(root, 'ws'),
    );
    assert.ok(check);
    assert.equal(check.status, 'warn');
    assert.match(check.summary, /set panic = "abort"$/);
    assert.match(
      check.detail ?? '',
      new RegExp(
        `Not inspected: .*${escapeRegExp(join(root, 'ws', 'Cargo.toml'))}: not a regular file`,
      ),
    );
    assert.equal(check.fix?.length, 2);
  });
});

test(
  'doctor names a permission failure as a read error, not an encoding error',
  { skip: process.getuid?.() === 0 },
  () => {
    withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
      const manifestPath = join(dirname(path), 'Cargo.toml');
      writeFileSync(manifestPath, '[package]\nname = "core"\n');
      chmodSync(manifestPath, 0o000);
      try {
        const check = panicStrategyCheck(path);
        assert.ok(check);
        assert.equal(check.status, 'warn');
        assert.match(check.detail ?? '', /cannot read: EACCES/);
      } finally {
        chmodSync(manifestPath, 0o644);
      }
    });
  },
);

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test('doctor reports an undiscovered workspace root instead of passing', () => {
  withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
    const check = panicStrategyCheck(path, '[package]\nname = "core"\n');
    assert.ok(check);
    assert.equal(check.status, 'warn');
    assert.match(check.summary, /^Could not inspect .* for panic = "abort"$/);
    assert.match(check.detail ?? '', /workspace root not discovered — cargo not configured/);
    assert.deepEqual(check.fix, [
      `Run cargo metadata --manifest-path ${join(dirname(path), 'Cargo.toml')} to locate the workspace root profile`,
    ]);
  });
});

test('doctor inspects a host build manifest that is separate from the codegen manifest', () => {
  withConfig(
    {
      schema: './generated/schema.json',
      output: './generated',
      node: { rustManifest: './hosts/node-core/Cargo.toml' },
    },
    (path) => {
      const root = dirname(path);
      const hostManifest = join(root, 'hosts', 'node-core', 'Cargo.toml');
      mkdirSync(join(root, 'hosts', 'node-core'), { recursive: true });
      writeFileSync(
        hostManifest,
        '[package]\nname = "node-core"\n\n[profile.release]\npanic = "abort"\n',
      );
      const check = panicStrategyCheck(path, '[workspace]\nmembers = ["crates/core"]\n', root, {
        [`cargo metadata --format-version 1 --no-deps --manifest-path ${hostManifest}`]: {
          ok: true,
          stdout: JSON.stringify({
            workspace_root: dirname(hostManifest),
            packages: [{ name: 'node-core', manifest_path: hostManifest, targets: [] }],
          }),
          stderr: '',
        },
      });
      assert.ok(check);
      assert.equal(check.status, 'warn');
      assert.match(check.summary, /set panic = "abort"$/);
      assert.deepEqual(check.fix, [
        `Remove panic = "abort" from [profile.release] in ${hostManifest}`,
      ]);
    },
  );
});

test('doctor reports a host-only configuration as uninspected when cargo is unavailable', () => {
  withConfig(
    {
      schema: './generated/schema.json',
      output: './generated',
      node: { rustManifest: './hosts/node-core/Cargo.toml' },
    },
    (path) => {
      mkdirSync(join(dirname(path), 'hosts', 'node-core'), { recursive: true });
      writeFileSync(
        join(dirname(path), 'hosts', 'node-core', 'Cargo.toml'),
        '[package]\nname = "node-core"\n',
      );
      const report = collectDoctorReport(
        options(path),
        makeRunner({
          'rustc --version': { ok: true, stdout: 'rustc 1.88.0 (abc)', stderr: '' },
          'cargo --version': { ok: false, stdout: '', stderr: 'cargo: command not found' },
          'node --version': { ok: true, stdout: 'v22.0.0', stderr: '' },
        }),
      );
      const check = report.checks.find((entry) => entry.id === PANIC_STRATEGY_CHECK_ID);
      assert.ok(check);
      assert.equal(check.status, 'warn');
      assert.match(
        check.summary,
        /^Could not inspect .*hosts\/node-core\/Cargo\.toml for panic = "abort"$/,
      );
      assert.match(check.detail ?? '', /cargo is unavailable/);
    },
  );
});

test('doctor reports a configured host manifest that does not exist', () => {
  withConfig(
    {
      schema: './generated/schema.json',
      output: './generated',
      node: { rustManifest: 'missing/Cargo.toml' },
    },
    (path) => {
      writeFileSync(join(dirname(path), 'Cargo.toml'), '[workspace]\nmembers = ["crates/core"]\n');
      const report = collectDoctorReport(
        options(path),
        makeRunner({
          'rustc --version': { ok: true, stdout: 'rustc 1.88.0 (abc)', stderr: '' },
          'cargo --version': { ok: true, stdout: 'cargo 1.88.0', stderr: '' },
          'node --version': { ok: true, stdout: 'v22.0.0', stderr: '' },
        }),
      );
      const check = report.checks.find((entry) => entry.id === PANIC_STRATEGY_CHECK_ID);
      assert.ok(check);
      assert.equal(check.status, 'warn');
      assert.match(check.detail ?? '', /missing\/Cargo\.toml: configured manifest does not exist/);
    },
  );
});

test('doctor fails the manifest check and reports the gap when codegen.rustManifest is missing', () => {
  withConfig(
    {
      schema: './generated/schema.json',
      output: './generated',
      codegen: { rustManifest: 'missing/Cargo.toml' },
      node: { rustManifest: 'host/Cargo.toml' },
    },
    (path) => {
      mkdirSync(join(dirname(path), 'host'), { recursive: true });
      writeFileSync(join(dirname(path), 'host', 'Cargo.toml'), '[package]\nname = "host"\n');
      const report = collectDoctorReport(
        options(path),
        makeRunner({
          'rustc --version': { ok: true, stdout: 'rustc 1.88.0 (abc)', stderr: '' },
          'cargo --version': { ok: true, stdout: 'cargo 1.88.0', stderr: '' },
          'node --version': { ok: true, stdout: 'v22.0.0', stderr: '' },
        }),
      );
      const manifestCheck = report.checks.find((entry) => entry.id === 'codegen.rust_manifest');
      assert.ok(manifestCheck);
      assert.equal(manifestCheck.status, 'fail');
      assert.match(
        manifestCheck.summary,
        /Configured Cargo manifest does not exist: .*missing\/Cargo\.toml/,
      );
      const strategyCheck = report.checks.find((entry) => entry.id === PANIC_STRATEGY_CHECK_ID);
      assert.ok(strategyCheck);
      assert.equal(strategyCheck.status, 'warn');
      assert.match(
        strategyCheck.detail ?? '',
        /missing\/Cargo\.toml: configured manifest does not exist/,
      );
    },
  );
});

test('doctor skips the panic strategy check without a Cargo manifest', () => {
  withConfig({ schema: './generated/schema.json', output: './generated', node: {} }, (path) => {
    const check = panicStrategyCheck(path);
    assert.ok(check);
    assert.equal(check.status, 'skip');
  });
});

test('missing Android NDK reports the pinned version and an actionable fix', () => {
  withConfig(
    { schema: './generated/schema.json', output: './generated', reactNative: {} },
    (path) => {
      const report = collectDoctorReport(
        options(path),
        makeRunner({
          'rustc --version': { ok: true, stdout: 'rustc 1.88.0 (abc)', stderr: '' },
          'cargo --version': { ok: true, stdout: 'cargo 1.88.0', stderr: '' },
          'node --version': { ok: true, stdout: 'v20.0.0', stderr: '' },
          'xcodebuild -version': { ok: false, stdout: '', stderr: 'not macOS' },
          'pod --version': { ok: false, stdout: '', stderr: 'missing' },
          'java -version': { ok: true, stdout: '', stderr: 'openjdk version "17.0.10"' },
          'adb version': { ok: true, stdout: 'Android Debug Bridge version 1.0.41', stderr: '' },
          'sdkmanager --version': { ok: true, stdout: '12.0', stderr: '' },
          'rustup target list --installed': {
            ok: true,
            stdout: 'aarch64-linux-android\nx86_64-linux-android\n',
            stderr: '',
          },
        }),
      );
      const ndk = report.checks.find((check) => check.id === 'rn.android.ndk');
      assert.equal(ndk?.status, 'fail');
      assert.match(ndk?.summary ?? '', /27\.1\.12297006/);
      assert.ok(ndk?.fix?.some((line) => line.includes('sdkmanager')));
    },
  );
});

test('doctor formatters expose stable JSON and readable fixes', () => {
  const report = {
    schemaVersion: 1 as const,
    checks: [
      {
        id: 'rustc.msrv',
        status: 'pass' as const,
        required: true,
        summary: 'Rust 1.88.0 satisfies MSRV 1.88',
      },
      {
        id: 'rn.android.ndk',
        status: 'fail' as const,
        required: true,
        summary: 'Android NDK 27.1.12297006 is missing',
        fix: ['sdkmanager "ndk;27.1.12297006"'],
      },
    ],
  };
  assert.deepEqual(JSON.parse(formatDoctorJson(report)), report);
  assert.match(formatDoctorText(report), /PASS rustc\.msrv/);
  assert.match(formatDoctorText(report), /fix: sdkmanager/);
});

test('doctor args default to unikit.json and text output', () => {
  assert.deepEqual(parseDoctorArgs([]), {
    configPath: 'unikit.json',
    format: 'text',
    strict: false,
  });
  assert.deepEqual(
    parseDoctorArgs(['--config', './app/unikit.json', '--format', 'json', '--strict']),
    {
      configPath: './app/unikit.json',
      format: 'json',
      strict: true,
    },
  );
});

// --- 다중 타깃 매트릭스 ---

/** 매트릭스 테스트용 프로젝트 fixture — unikit.json 외 파일도 함께 쓴다. */
function withProject(files: Record<string, string>, callback: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'unikit-doctor-matrix-'));
  for (const [name, content] of Object.entries(files)) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  try {
    callback(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const CARGO_TOML =
  '[package]\nname = "app"\n\n[lib]\ncrate-type = ["rlib", "cdylib", "staticlib"]\n';

const SCHEMA_CONTENT = '{}\n';

function metadataRunner(root: string, packages: Array<Record<string, unknown>>): DoctorRunner {
  return makeRunner({
    'rustc --version': { ok: true, stdout: 'rustc 1.88.0 (abc)', stderr: '' },
    'cargo --version': { ok: true, stdout: 'cargo 1.88.0', stderr: '' },
    'node --version': { ok: true, stdout: 'v20.0.0', stderr: '' },
    'bun --version': { ok: true, stdout: '1.4.0', stderr: '' },
    'c++ --version': { ok: true, stdout: 'Apple clang version 15.0.0', stderr: '' },
    'cmake --version': { ok: true, stdout: 'cmake version 3.29.0', stderr: '' },
    'pkg-config --version': { ok: true, stdout: 'pkg-config version 1.6.3', stderr: '' },
    'java -version': { ok: true, stdout: '', stderr: 'openjdk version "17.0.10"' },
    'adb version': { ok: true, stdout: 'Android Debug Bridge version 1.0.41', stderr: '' },
    'sdkmanager --version': { ok: true, stdout: '12.0', stderr: '' },
    'rustup target list --installed': {
      ok: true,
      stdout: 'aarch64-linux-android\nx86_64-linux-android\n',
      stderr: '',
    },
    [`cargo metadata --format-version 1 --no-deps --manifest-path ${join(root, 'Cargo.toml')}`]: {
      ok: true,
      stdout: JSON.stringify({ target_directory: root, packages }),
      stderr: '',
    },
    [`cargo metadata --format-version 1 --no-deps --manifest-path ${join(root, 'alt/Cargo.toml')}`]:
      {
        ok: true,
        stdout: JSON.stringify({
          target_directory: root,
          packages: [
            {
              name: 'alt',
              manifest_path: join(root, 'alt/Cargo.toml'),
              targets: [{ name: 'alt', crate_types: ['rlib', 'cdylib'] }],
            },
          ],
        }),
        stderr: '',
      },
  });
}

test('doctor distinguishes generated minimal batch support from a live device check', () => {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: 'schema.json',
        output: 'out',
        reactNative: { rustManifest: './Cargo.toml' },
      }),
      'Cargo.toml': CARGO_TOML,
      'modules/unikit-bridge/StaticFrames.hpp': 'install("invokeFrameBatch")',
    },
    (root) => {
      for (const chunks of [true, false]) {
        const runner = metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [{ name: 'app', crate_types: ['staticlib'] }],
            metadata: { unikit: { 'rn-profile': 'minimal' } },
            features: { default: chunks ? ['media'] : [], media: ['chunks'] },
          },
        ]);
        const report = collectDoctorReport(options(join(root, 'unikit.json')), runner);
        const route = report.checks.find((item) => item.id === 'transport.reactNative')!;
        assert.match(route.summary, /minimal JSI Frame.*batch entry generated/);
        assert.match(route.summary, chunks ? /65568 bytes/ : /128 bytes/);
        assert.match(route.detail!, /device check/);
        assert.equal(
          JSON.parse(formatDoctorJson(report)).checks.find(
            (item: DoctorCheck) => item.id === route.id,
          ).summary,
          route.summary,
        );
      }
    },
  );
});

test('doctor uses the add scaffold codegen manifest when the Bun section omits one', () => {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: 'schema.json',
        output: 'out',
        codegen: { rustManifest: 'alt/Cargo.toml' },
        bun: {},
      }),
      'alt/Cargo.toml': CARGO_TOML,
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, []),
      );
      assert.equal(report.checks.find((item) => item.id === 'section.bun.build')?.status, 'pass');
    },
  );
});

const HOST_SECTIONS = {
  codegen: { rustManifest: './Cargo.toml' },
  node: { rustManifest: './Cargo.toml' },
  bun: { rustManifest: './Cargo.toml', rustLibrary: 'app' },
  reactNative: { rustManifest: './Cargo.toml', rustLibrary: 'app' },
};

function withWorkflowDoctor(
  config: Record<string, unknown>,
  versions: { node: string; bun: string },
  callback: (report: ReturnType<typeof collectDoctorReport>) => void,
): void {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        ...config,
      }),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': SCHEMA_CONTENT,
      'generated/.unikit-generated.json': JSON.stringify({
        schemaVersion: 1,
        schemaHash: sha256(SCHEMA_CONTENT),
        generatorVersion: cliVersion,
        files: [],
      }),
    },
    (root) => {
      const available = metadataRunner(root, [
        {
          name: 'app',
          manifest_path: join(root, 'Cargo.toml'),
          targets: [
            { name: 'app', crate_types: ['rlib', 'cdylib', 'staticlib'] },
            { name: 'generate', kind: ['bin'] },
          ],
        },
      ]);
      const runner: DoctorRunner = (command, args) => {
        if (command === 'c++' || command === 'cmake')
          return { ok: false, stdout: '', stderr: `${command} missing` };
        if (command === 'node' || command === 'bun')
          return { ok: true, stdout: versions[command], stderr: '' };
        return available(command, args);
      };
      callback(collectDoctorReport(options(join(root, 'unikit.json')), runner));
    },
  );
}

test('Node/Bun-only doctor stays usable without C++ or CMake', () => {
  withWorkflowDoctor({ node: {}, bun: {} }, { node: 'v20.0.0', bun: '1.4.1' }, (report) => {
    assert.equal(doctorExitCode(report, false), 0, formatDoctorText(report));
    for (const id of ['toolchain.cpp', 'toolchain.cmake']) {
      const tool = report.checks.find((item) => item.id === id);
      assert.equal(tool?.status, 'skip');
      assert.equal(tool?.required, false);
    }
  });
});

test('configured C++ output keeps compiler failure without assuming a CMake build', () => {
  withWorkflowDoctor(
    { node: {}, cppOutput: './cpp' },
    { node: 'v20.0.0', bun: '1.4.1' },
    (report) => {
      assert.equal(doctorExitCode(report, false), 1);
      assert.equal(report.checks.find((item) => item.id === 'toolchain.cpp')?.status, 'fail');
      assert.equal(report.checks.find((item) => item.id === 'toolchain.cmake')?.status, 'skip');
    },
  );
});

test('doctor rejects installed JavaScript runtimes below the advertised minimums', () => {
  withWorkflowDoctor({}, { node: 'v16.20.2', bun: '1.3.9' }, (report) => {
    assert.equal(report.checks.find((item) => item.id === 'js.runtime')?.status, 'fail');
    assert.equal(doctorExitCode(report, false), 1);
    assert.match(formatDoctorText(report), /Node.js 18\+.*Bun 1\.4\+/);
  });
});

test('the Node adapter remains usable with a compatible Bun fallback', () => {
  withWorkflowDoctor({ node: {}, bun: {} }, { node: 'v16.20.2', bun: '1.4.1' }, (report) => {
    assert.equal(report.checks.find((item) => item.id === 'js.runtime')?.status, 'pass');
    assert.equal(report.matrix?.rows.find((row) => row.target === 'node')?.runtime, 'OK');
    assert.equal(report.matrix?.rows.find((row) => row.target === 'bun')?.runtime, 'OK');
    assert.equal(doctorExitCode(report, false), 0);
  });
});

test('a compatible Node cannot hide an incompatible configured Bun runtime', () => {
  withWorkflowDoctor({ node: {}, bun: {} }, { node: 'v20.0.0', bun: '1.3.9' }, (report) => {
    assert.equal(report.checks.find((item) => item.id === 'js.runtime')?.status, 'pass');
    assert.equal(report.matrix?.rows.find((row) => row.target === 'node')?.runtime, 'OK');
    assert.equal(report.matrix?.rows.find((row) => row.target === 'bun')?.runtime, 'FAIL');
    assert.equal(doctorExitCode(report, false), 1);
  });
});

test('multi-section config collects a matrix row for every host section', () => {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        ...HOST_SECTIONS,
      }),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': '{}\n',
      'generated/.unikit-generated.json': JSON.stringify({
        schemaVersion: 1,
        schemaHash: sha256('{}\n'),
        generatorVersion: cliVersion,
        files: [],
      }),
      'ndk/source.properties': '',
    },
    (root) => {
      const report = collectDoctorReport(
        optionsWithNdk(join(root, 'unikit.json'), join(root, 'ndk')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib', 'cdylib', 'staticlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      assert.ok(report.matrix, 'matrix should exist for 3 host sections');
      assert.deepEqual(
        report.matrix.rows.map((row) => row.target),
        ['node', 'bun', 'reactNative'],
      );
      for (const row of report.matrix.rows) {
        assert.equal(row.build, 'OK', `${row.target} build should be OK`);
        assert.equal(row.contract, 'OK', `${row.target} contract should be OK`);
        assert.equal(row.runtime, 'OK', `${row.target} runtime should be OK`);
        assert.equal(row.notes, '—');
      }
      assert.deepEqual(report.matrix.warnings, []);
    },
  );
});

test('a red section fails the run without aborting the other sections', () => {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        ...HOST_SECTIONS,
        bun: { rustManifest: './Cargo.toml', rustLibrary: 'phantom_lib' },
      }),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': '{}\n',
      'generated/.unikit-generated.json': JSON.stringify({
        schemaVersion: 1,
        schemaHash: sha256('{}\n'),
        generatorVersion: cliVersion,
        files: [],
      }),
      'ndk/source.properties': '',
    },
    (root) => {
      const report = collectDoctorReport(
        optionsWithNdk(join(root, 'unikit.json'), join(root, 'ndk')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib', 'cdylib', 'staticlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      assert.ok(report.matrix);
      const bun = report.matrix.rows.find((row) => row.target === 'bun');
      assert.equal(bun?.build, 'FAIL');
      assert.match(bun?.notes ?? '', /rustLibrary missing/);
      // 다른 섹션은 여전히 수집·통과한다.
      for (const target of ['node', 'reactNative'] as const) {
        const row: DoctorMatrixRow | undefined = report.matrix.rows.find(
          (entry) => entry.target === target,
        );
        assert.equal(row?.build, 'OK', `${target} build should survive the bun failure`);
        assert.ok(report.checks.some((check) => check.id === `section.${target}.build`));
      }
      assert.equal(doctorExitCode(report, false), 1);
    },
  );
});

test('sections referencing different Rust manifests emit one consistency warning', () => {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        ...HOST_SECTIONS,
        bun: { rustManifest: './alt/Cargo.toml', rustLibrary: 'alt' },
      }),
      'Cargo.toml': CARGO_TOML,
      'alt/Cargo.toml': '[package]\nname = "alt"\n\n[lib]\ncrate-type = ["rlib", "cdylib"]\n',
      'generated/schema.json': '{}\n',
      'generated/.unikit-generated.json': JSON.stringify({
        schemaVersion: 1,
        schemaHash: sha256('{}\n'),
        generatorVersion: cliVersion,
        files: [],
      }),
      'ndk/source.properties': '',
    },
    (root) => {
      const report = collectDoctorReport(
        optionsWithNdk(join(root, 'unikit.json'), join(root, 'ndk')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib', 'cdylib', 'staticlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      const consistency = report.checks.find((check) => check.id === 'config.rust_consistency');
      assert.equal(consistency?.status, 'warn');
      assert.match(consistency?.summary ?? '', /multiple Rust backends referenced/);
      assert.equal(report.matrix?.warnings.length, 1);
      // 경고 1줄이 텍스트 매트릭스에도 렌더된다.
      assert.match(formatDoctorText(report), /! multiple Rust backends referenced/);
      // 경고는 required 가 아니므로 non-strict 종료 코드는 0 이다.
      assert.equal(doctorExitCode(report, false), 0);
    },
  );
});

test('consistency diagnostics preserve literal pipes in manifest paths', () => {
  withConfig(
    {
      schema: './generated/schema.json',
      output: './generated',
      ...HOST_SECTIONS,
      bun: { rustManifest: './a|b/Cargo.toml', rustPackage: 'backend' },
    },
    (path) => {
      const { checks } = collectDoctorReport(options(path), makeRunner({}));
      const warning = checks.find((item) => item.id === 'config.rust_consistency');
      assert.ok(
        warning?.detail?.includes(`${join(dirname(path), 'a|b', 'Cargo.toml')} package backend`),
      );
    },
  );
});

test('single-section config stays matrix-free for backward compatibility', () => {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        node: { rustManifest: './Cargo.toml' },
      }),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': '{}\n',
      'generated/.unikit-generated.json': JSON.stringify({
        schemaVersion: 1,
        schemaHash: sha256('{}\n'),
        generatorVersion: cliVersion,
        files: [],
      }),
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      assert.equal(report.matrix, undefined);
      assert.ok(!formatDoctorText(report).includes('target '));
      // 섹션 검사 자체는 단일 섹션에서도 실행된다.
      assert.ok(report.checks.some((check) => check.id === 'section.node.build'));
      assert.equal(doctorExitCode(report, false), 0);
    },
  );
});

test('text formatter renders the matrix table', () => {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        ...HOST_SECTIONS,
      }),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': '{}\n',
      'generated/.unikit-generated.json': JSON.stringify({
        schemaVersion: 1,
        schemaHash: sha256('{}\n'),
        generatorVersion: cliVersion,
        files: [],
      }),
      'ndk/source.properties': '',
    },
    (root) => {
      const report = collectDoctorReport(
        optionsWithNdk(join(root, 'unikit.json'), join(root, 'ndk')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib', 'cdylib', 'staticlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      const text = formatDoctorText(report);
      assert.match(text, /target\s+build\s+contract\s+runtime\s+notes/);
      assert.match(text, /node\s+OK\s+OK\s+OK\s+—/);
      assert.match(text, /reactNative\s+OK\s+OK\s+OK\s+—/);
    },
  );
});

test('async doctor prefetches per-section cargo metadata probes', async () => {
  const root = mkdtempSync(join(tmpdir(), 'unikit-doctor-matrix-async-'));
  const path = join(root, 'unikit.json');
  writeFileSync(
    path,
    `${JSON.stringify({
      schema: './generated/schema.json',
      output: './generated',
      ...HOST_SECTIONS,
    })}\n`,
  );
  try {
    const report = await collectDoctorReportAsync(
      { ...options(path), fetchImpl: rejectingFetch() },
      async (command, args) => ({
        ok: true,
        stdout:
          command === 'rustc'
            ? 'rustc 1.88.0'
            : command === 'cargo' && args[0] === 'metadata'
              ? JSON.stringify({
                  target_directory: root,
                  packages: [
                    {
                      name: 'app',
                      manifest_path: join(root, 'Cargo.toml'),
                      targets: [
                        { name: 'app', crate_types: ['rlib', 'cdylib', 'staticlib'] },
                        { name: 'generate', kind: ['bin'] },
                      ],
                    },
                  ],
                })
              : '',
        stderr: '',
      }),
    );
    assert.ok(report.matrix);
    assert.ok(
      !report.checks.some((check) => check.detail?.includes('probe was not prefetched')),
      'every matrix probe must be prefetched',
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('tauri matrix row has an em-dash build cell and a runtime cell driven by tauri.platform_tools', () => {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        codegen: { rustManifest: './Cargo.toml' },
        node: { rustManifest: './Cargo.toml' },
        tauri: {},
      }),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': '{}\n',
      'generated/.unikit-generated.json': JSON.stringify({
        schemaVersion: 1,
        schemaHash: sha256('{}\n'),
        generatorVersion: cliVersion,
        files: [],
      }),
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      assert.ok(report.matrix, 'node+tauri is a 2-section config, so the matrix exists');
      assert.deepEqual(
        report.matrix.rows.map((row) => row.target),
        ['node', 'tauri'],
      );
      // tauri 섹션은 Rust 빌드 설정이 없다 — build 셀은 평가 대상이 아님('—').
      const tauri = report.matrix.rows.find((row) => row.target === 'tauri');
      assert.equal(tauri?.build, '—');
      assert.ok(!report.checks.some((check) => check.id === 'section.tauri.build'));
      // runtime 셀은 tauri.platform_tools 프리브 결과에 따른다 — id 변경 시 이 테스트가 red.
      assert.ok(
        report.checks.some((check) => check.id === 'tauri.platform_tools'),
        'runtime column must be driven by the tauri.platform_tools probe',
      );
      assert.equal(tauri?.runtime, 'OK');
      const failing = collectDoctorReport(
        options(join(root, 'unikit.json')),
        makeRunner({
          ...Object.fromEntries(
            [
              'rustc --version',
              'cargo --version',
              'node --version',
              'bun --version',
              'c++ --version',
              'cmake --version',
            ].map((probe) => [probe, { ok: true, stdout: 'ok', stderr: '' }]),
          ),
          [`cargo metadata --format-version 1 --no-deps --manifest-path ${join(root, 'Cargo.toml')}`]:
            {
              ok: true,
              stdout: JSON.stringify({
                target_directory: root,
                packages: [
                  {
                    name: 'app',
                    manifest_path: join(root, 'Cargo.toml'),
                    targets: [
                      { name: 'app', crate_types: ['rlib'] },
                      { name: 'generate', kind: ['bin'] },
                    ],
                  },
                ],
              }),
              stderr: '',
            },
          // tauri.platform_tools 프리브(linux 에서는 pkg-config --version)가 실패한다.
          'pkg-config --version': { ok: false, stdout: '', stderr: 'pkg-config missing' },
        }),
      );
      assert.equal(failing.matrix?.rows.find((row) => row.target === 'tauri')?.runtime, 'FAIL');
    },
  );
});

test('async doctor prefetches divergent section manifests without false prefetch failures', async () => {
  // bun 섹션만 codegen 매니페스트와 다른 alt/Cargo.toml 을 가리킨다 — 프리페치 루프의
  // 존재 이유를 검증하는 케이스 (모두 같은 매니페스트면 루프를 되돌려도 통과한다).
  const root = mkdtempSync(join(tmpdir(), 'unikit-doctor-matrix-divergent-'));
  const path = join(root, 'unikit.json');
  writeFileSync(
    path,
    `${JSON.stringify({
      schema: './generated/schema.json',
      output: './generated',
      ...HOST_SECTIONS,
      bun: { rustManifest: './alt/Cargo.toml', rustLibrary: 'alt' },
    })}\n`,
  );
  writeFileSync(join(root, 'Cargo.toml'), CARGO_TOML);
  mkdirSync(join(root, 'alt'), { recursive: true });
  writeFileSync(
    join(root, 'alt/Cargo.toml'),
    '[package]\nname = "alt"\n\n[lib]\ncrate-type = ["rlib", "cdylib"]\n',
  );
  const probes: string[] = [];
  try {
    // fetchImpl 미주입 시 이 테스트가 실제 네트워크(registry 프리브)에 닿는다 — 밀폐 유지.
    const report = await collectDoctorReportAsync(
      { ...options(path), fetchImpl: rejectingFetch() },
      async (command, args) => {
        probes.push([command, ...args].join(' '));
        if (command === 'cargo' && args[0] === 'metadata') {
          const manifestPath = args[args.length - 1]!;
          const isAlt = manifestPath.endsWith('alt/Cargo.toml');
          return {
            ok: true,
            stdout: JSON.stringify({
              target_directory: root,
              packages: [
                {
                  name: isAlt ? 'alt' : 'app',
                  manifest_path: isAlt ? join(root, 'alt/Cargo.toml') : join(root, 'Cargo.toml'),
                  targets: isAlt
                    ? [{ name: 'alt', crate_types: ['rlib', 'cdylib'] }]
                    : [
                        { name: 'app', crate_types: ['rlib', 'cdylib', 'staticlib'] },
                        { name: 'generate', kind: ['bin'] },
                      ],
                },
              ],
            }),
            stderr: '',
          };
        }
        return { ok: true, stdout: command === 'rustc' ? 'rustc 1.88.0' : '', stderr: '' };
      },
    );
    // (a) alt 매니페스트에 대한 cargo metadata 프리페치가 실제로 요청됐다.
    const altProbe = probes.find(
      (probe) => probe.startsWith('cargo metadata') && probe.endsWith('alt/Cargo.toml'),
    );
    assert.ok(altProbe, 'divergent bun manifest must be prefetched');
    // (b) bun build 검사는 프리페치 실패 오탈이 아니라 실제 판정(cdylib 발견)이다.
    const bunBuild = report.checks.find((check) => check.id === 'section.bun.build');
    assert.equal(bunBuild?.status, 'pass');
    assert.match(bunBuild?.summary ?? '', /cdylib alt/);
    assert.ok(
      !report.checks.some((check) => check.detail?.includes('probe was not prefetched')),
      'no probe-prefetch false FAIL anywhere in the report',
    );
    assert.ok(report.matrix);
    // bun 이 다른 매니페스트를 가리키므로 교차 일관성 경고가 1건 발생한다.
    assert.equal(report.matrix.warnings.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ── wasm dev 타깃 고지 (Task A3) ─────────────────────────────────────────────
//
// dev.target=wasm 은 협동형(단일스레드) 취소만 재현한다 — 동시성 버그(race/취소/
// 백프레셔)는 wasm dev 에서 절대 재현되지 않으므로 doctor 가 loud 경고해야 하고,
// wasm32 빌드 타깃 설치 여부도 필수 검사로 확인한다. 네이티브 타깃은 어느 쪽도
// 수집하지 않는다(절대 음성).

const WASM_DEV_CONFIG = {
  schema: './generated/schema.json',
  output: './generated',
  reactNative: { rustManifest: './Cargo.toml', rustLibrary: 'app' },
  dev: { target: 'wasm', wasm: { engine: 'wasm3' } },
};

test('wasm dev target warns about cooperative cancellation and checks the wasm32 rust target', () => {
  withProject(
    {
      'unikit.json': JSON.stringify(WASM_DEV_CONFIG),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': '{}\n',
      // reactNative 섹션이 있어 Android 검사(NDK 포함)가 켜진다 — NDK fixture 로
      // 통과시켜 종료 코드 판정을 wasm 검사만으로 고립시킨다.
      'ndk/source.properties': '',
    },
    (root) => {
      const base = metadataRunner(root, [
        {
          name: 'app',
          manifest_path: join(root, 'Cargo.toml'),
          targets: [
            { name: 'app', crate_types: ['rlib', 'staticlib', 'cdylib'] },
            { name: 'generate', kind: ['bin'] },
          ],
        },
      ]);
      const runner: DoctorRunner = (command, args) => {
        if (command === 'rustup')
          return {
            ok: true,
            stdout: 'aarch64-linux-android\nx86_64-linux-android\nwasm32-unknown-unknown\n',
            stderr: '',
          };
        return base(command, args);
      };
      const report = collectDoctorReport(
        optionsWithNdk(join(root, 'unikit.json'), join(root, 'ndk')),
        runner,
      );
      const warning = report.checks.find((candidate) => candidate.id === 'dev.wasm.experimental');
      assert.equal(warning?.status, 'warn');
      assert.equal(warning?.required, false, 'the notice must not fail the doctor run');
      // summary 는 기계 판독 대비 영문 고정 — 한국어 고지는 detail 이다.
      assert.equal(
        warning?.summary,
        'wasm dev target: cooperative cancellation only — verify natively before release',
      );
      assert.match(
        warning?.detail ?? '',
        /협동형 취소만 유효 — 릴리스 전 native 검증 필수/,
        'the Korean cancellation-gap notice must live in the detail',
      );
      assert.ok(
        !report.checks.some(
          (candidate) => candidate.id === 'dev.wasm.rust_target' && candidate.status === 'fail',
        ),
      );
      // warn 은 required 가 아니므로 non-strict 종료 코드는 0 이다.
      assert.equal(doctorExitCode(report, false), 0);
      // 텍스트 출력에도 고지가 렌더된다.
      assert.match(formatDoctorText(report), /협동형 취소만 유효/);
    },
  );
});

test('wasm dev target fails the required check when the wasm32 rust target is missing', () => {
  withProject(
    {
      'unikit.json': JSON.stringify(WASM_DEV_CONFIG),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': '{}\n',
      'generated/.unikit-generated.json': JSON.stringify({
        schemaVersion: 1,
        schemaHash: sha256('{}\n'),
        generatorVersion: cliVersion,
        files: [],
      }),
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib', 'staticlib', 'cdylib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      const rustTarget = report.checks.find((candidate) => candidate.id === 'dev.wasm.rust_target');
      assert.equal(rustTarget?.status, 'fail', 'missing wasm32 target must fail a required check');
      assert.match(rustTarget?.summary ?? '', /wasm32-unknown-unknown/);
      assert.match((rustTarget?.fix ?? []).join(' '), /rustup target add wasm32-unknown-unknown/);
      // 필수 fail 이므로 non-strict 종료 코드는 1 — wasm32 없이 dev 를 진행하면 안 된다.
      assert.equal(doctorExitCode(report, false), 1);
    },
  );
});

// ── 코드젠 산출물 신선도 (codegen.generated_freshness) ────────────────────────
//
// .unikit-generated.json 매니페스트가 현재 schema.json / 제너레이터 버전과
// 일치하지 않으면 스테일이다 — 치명이 아니라 안내이므로 전부 warn(required: false).
// 바이트 전수 검증은 codegen --check 의 소관이고 doctor 는 읽기 전용 저비용 유지.

function withFreshProject(manifest: object | null, callback: (root: string) => void): void {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        node: { rustManifest: './Cargo.toml' },
      }),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': SCHEMA_CONTENT,
      ...(manifest === null
        ? {}
        : { 'generated/.unikit-generated.json': `${JSON.stringify(manifest)}\n` }),
    },
    callback,
  );
}

test('doctor flags missing generated manifest', () => {
  withFreshProject(null, (root) => {
    const report = collectDoctorReport(
      options(join(root, 'unikit.json')),
      metadataRunner(root, []),
    );
    const freshness = report.checks.find((check) => check.id === 'codegen.generated_freshness');
    assert.equal(freshness?.status, 'warn');
    assert.equal(freshness?.required, false);
    assert.match((freshness?.fix ?? []).join(' '), /rustra codegen/);
  });
});

test('doctor flags schema drift after schema.json change', () => {
  withFreshProject(
    {
      schemaVersion: 1,
      schemaHash: sha256('{"stale": true}'),
      generatorVersion: cliVersion,
      files: [],
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      const freshness = report.checks.find((check) => check.id === 'codegen.generated_freshness');
      assert.equal(freshness?.status, 'warn');
      assert.match(freshness?.summary ?? '', /schema/);
    },
  );
});

test('doctor flags generator version drift', () => {
  withFreshProject(
    {
      schemaVersion: 1,
      schemaHash: sha256(SCHEMA_CONTENT),
      generatorVersion: '0.0.0-dev',
      files: [],
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      const freshness = report.checks.find((check) => check.id === 'codegen.generated_freshness');
      assert.equal(freshness?.status, 'warn');
      assert.match(freshness?.summary ?? '', /version|generator/i);
    },
  );
});

test('doctor passes fresh generated output', () => {
  withFreshProject(
    {
      schemaVersion: 1,
      schemaHash: sha256(SCHEMA_CONTENT),
      generatorVersion: cliVersion,
      files: [],
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      const freshness = report.checks.find((check) => check.id === 'codegen.generated_freshness');
      assert.equal(freshness?.status, 'pass');
      // 감사 #3 고지 — 이 검사는 스키마 프리브(매니페스트 해시) 신선도만 확인한다.
      // 실제 invoke 를 서브하는 런타임 바이너리는 codegen 이 재빌드하지 않으므로,
      // PASS 여도 cargo build 전까지 contract.mismatch 가 날 수 있음을 텍스트가
      // 명시해야 한다(스키마 프리브 vs 런타임 바이너리 구별).
      assert.match(freshness?.summary ?? '', /schema/i);
      assert.match(
        `${freshness?.summary ?? ''} ${freshness?.detail ?? ''}`,
        /runtime binary/i,
        'freshness disclosure must distinguish the schema probe from the runtime binary',
      );
      assert.match(
        `${freshness?.summary ?? ''} ${freshness?.detail ?? ''}`,
        /cargo build/,
        'freshness disclosure must point at cargo build as the remedy',
      );
      assert.equal(doctorExitCode(report, false), 0);
      assert.equal(doctorExitCode(report, true), 0);
    },
  );
});

test('freshness check is skipped when the schema itself is missing', () => {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        node: { rustManifest: './Cargo.toml' },
      }),
      'Cargo.toml': CARGO_TOML,
      // schema.json 이 없다 — codegen.schema_output 이 이미 warn 이므로 이중 보고하지 않는다.
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      const freshness = report.checks.find((check) => check.id === 'codegen.generated_freshness');
      assert.equal(freshness?.status, 'skip');
    },
  );
});

// ── 디바이스 토큰 릴리스 벽 (codegen.device_catalog) ──────────────────────────
//
// debug 빌드가 수용한 카탈로그 밖 토큰을 릴리스 전에 보고한다(Dev Tier C절).
// release 빌드는 등록 시점 패닉 — doctor 가 JS 쪽 벽으로 이중화한다.

function withDeviceProject(schema: object, callback: (root: string) => void): void {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        node: { rustManifest: './Cargo.toml' },
      }),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': JSON.stringify(schema),
    },
    callback,
  );
}

test('doctor passes device tokens inside the catalog', () => {
  withDeviceProject(
    {
      deviceCapabilities: ['camera', 'bluetooth'],
      commands: [{ name: 'scan_tags', devices: ['camera'] }],
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, []),
      );
      const verdict = report.checks.find((check) => check.id === 'codegen.device_catalog');
      assert.equal(verdict?.status, 'pass');
    },
  );
});

test('doctor fails on device tokens outside the catalog', () => {
  withDeviceProject(
    {
      deviceCapabilities: ['camera', 'bluetooth'],
      commands: [{ name: 'scan_tags', devices: ['camera', 'nfc-legacy-reader'] }],
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, []),
      );
      const verdict = report.checks.find((check) => check.id === 'codegen.device_catalog');
      assert.equal(verdict?.status, 'fail');
      assert.equal(verdict?.required, true);
      assert.match(verdict?.summary ?? '', /nfc-legacy-reader/);
    },
  );
});

test('doctor warns when declared devices lack the catalog field', () => {
  withDeviceProject({ commands: [{ name: 'scan_tags', devices: ['camera'] }] }, (root) => {
    const report = collectDoctorReport(
      options(join(root, 'unikit.json')),
      metadataRunner(root, []),
    );
    const verdict = report.checks.find((check) => check.id === 'codegen.device_catalog');
    assert.equal(verdict?.status, 'warn');
    assert.equal(verdict?.required, false);
  });
});

test('doctor skips the catalog check without device declarations', () => {
  withDeviceProject({ deviceCapabilities: ['camera'], commands: [{ name: 'add' }] }, (root) => {
    const report = collectDoctorReport(
      options(join(root, 'unikit.json')),
      metadataRunner(root, []),
    );
    const verdict = report.checks.find((check) => check.id === 'codegen.device_catalog');
    assert.equal(verdict?.status, 'skip');
  });
});

// ── registry 도달성 (registry.reachability) ──────────────────────────────────
//
// 프록시 뒤 사용자의 첫 cargo build 는 crates.io 도달 실패로 22초 무응답 + 원문
// 영문 cargo 에러로 끝난다 — cargo 가 실패한 뒤가 아니라 doctor 가 미리 진단한다.
// 네트워크 실패는 환경 문제이지 설치 결함이 아니므로 warn(required: false)이
// 상한이다(fail-closed 금지 — 네트워크 없는 CI 에서 doctor 가 빨개지는 것을 막는다).

const REGISTRY_CONFIG = {
  schema: './generated/schema.json',
  output: './generated',
  node: { rustManifest: './Cargo.toml' },
};

/** 도달성 테스트 프로젝트 — Cargo.toml 이 있어야 section/codegen 검사가 실패하지 않는다. */
function withRegistryProject(
  callback: (root: string, path: string) => Promise<void>,
): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'unikit-doctor-registry-'));
  const path = join(root, 'unikit.json');
  writeFileSync(path, `${JSON.stringify(REGISTRY_CONFIG)}\n`);
  writeFileSync(join(root, 'Cargo.toml'), CARGO_TOML);
  return callback(root, path).finally(() => rmSync(root, { recursive: true, force: true }));
}

/** fetch 주입형 options — 실제 네트워크 없이 도달성 판정을 고정한다(샌드박스 무네트워크). */
function optionsWithFetch(configPath: string, fetchImpl: DoctorFetcher): DoctorOptions {
  return { configPath, strict: false, platform: 'linux', env: {}, fetchImpl };
}

/** 명령 프리브를 전부 스텁하는 비동기 러너 — CI 의 실제 rustc 버전·cmake 존재와 무관하게 고정. */
function registryAsyncRunner(root: string, cargoOk = true): DoctorAsyncRunner {
  return async (command, args) => {
    if (command === 'cargo' && args[0] === '--version')
      return {
        ok: cargoOk,
        stdout: cargoOk ? 'cargo 1.88.0' : '',
        stderr: cargoOk ? '' : 'missing',
      };
    if (command === 'cargo' && args[0] === 'metadata')
      return {
        ok: cargoOk,
        stdout: cargoOk
          ? JSON.stringify({
              target_directory: root,
              packages: [
                {
                  name: 'app',
                  manifest_path: join(root, 'Cargo.toml'),
                  targets: [
                    { name: 'app', crate_types: ['rlib'] },
                    { name: 'generate', kind: ['bin'] },
                  ],
                },
              ],
            })
          : '',
        stderr: cargoOk ? '' : 'cargo metadata unavailable',
      };
    const stdout =
      command === 'rustc'
        ? 'rustc 1.88.0'
        : command === 'node'
          ? 'v20.0.0'
          : command === 'bun'
            ? '1.4.1'
            : '';
    return { ok: true, stdout, stderr: '' };
  };
}

/** registry.reachability 검사를 꺼내온다 — 모든 도달성 테스트가 같은 방식으로 접근한다. */
function findRegistry(report: { checks: DoctorCheck[] }): DoctorCheck | undefined {
  return report.checks.find((check) => check.id === REGISTRY_CHECK_ID);
}

/** 거절하는 fetch 주입 — 실제 네트워크에 닿지 않는 밀폐 테스트용 공통 시임. */
function rejectingFetch(message = 'getaddrinfo ENOTFOUND index.crates.io'): DoctorFetcher {
  return () => Promise.reject(new Error(message));
}

test('registry reachability passes when the probe fetch succeeds and cargo is present', async () => {
  await withRegistryProject(async (root, path) => {
    // 실제 fetch(globalThis)는 환경에 따라 실패할 수 있다 — 통과 경로는 200 응답을
    // 돌려주는 주입으로만 고정할 수 있다(프로덕션 기본값은 globalThis.fetch).
    const okFetch: DoctorFetcher = () => Promise.resolve(new Response('{}', { status: 200 }));
    const report = await collectDoctorReportAsync(
      optionsWithFetch(path, okFetch),
      registryAsyncRunner(root),
    );
    const registry = findRegistry(report);
    assert.ok(registry, 'cargo 가 있으면 도달성 검사 행이 존재해야 한다');
    assert.equal(registry?.status, 'pass');
    assert.equal(registry?.required, false);
  });
});

test('registry reachability warns with proxy/offline hints when the probe fetch fails', async () => {
  await withRegistryProject(async (root, path) => {
    // Node undici 의 실제 실패 형태 — "fetch failed" TypeError 에 원인은 cause 에 숨긴다.
    // detail 이 cause 문구를 끌어올려야 오프라인/프록시 사용자가 행동 가능한 힌트를 본다.
    const nodeStyleFetch: DoctorFetcher = () =>
      Promise.reject(
        new TypeError('fetch failed', {
          cause: new Error('getaddrinfo ENOTFOUND index.crates.io'),
        }),
      );
    const report = await collectDoctorReportAsync(
      optionsWithFetch(path, nodeStyleFetch),
      registryAsyncRunner(root),
    );
    const registry = findRegistry(report);
    assert.equal(registry?.status, 'warn', 'network failure must warn, never fail');
    assert.equal(registry?.required, false);
    assert.match(registry?.summary ?? '', /unreachable/i);
    assert.match(registry?.detail ?? '', /index\.crates\.io/);
    assert.match(
      registry?.detail ?? '',
      /ENOTFOUND/,
      'the undici cause message must surface, not the bare "fetch failed"',
    );
    assert.ok(
      (registry?.fix ?? []).some((line) => /CARGO_NET_OFFLINE|proxy/i.test(line)),
      'fix hints must mention offline flag or proxy',
    );
    // warn 은 required 가 아니므로 — 다른 필수 검사가 전부 green 일 때 — 종료 코드는 0 이다.
    assert.equal(doctorExitCode(report, false), 0);
  });
});

test('registry reachability warns when the registry responds with a non-200 status', async () => {
  await withRegistryProject(async (root, path) => {
    const serverErrorFetch: DoctorFetcher = () =>
      Promise.resolve(new Response('unavailable', { status: 503 }));
    const report = await collectDoctorReportAsync(
      optionsWithFetch(path, serverErrorFetch),
      registryAsyncRunner(root),
    );
    const registry = findRegistry(report);
    assert.equal(registry?.status, 'warn', 'a reachable-but-broken registry is still only a warn');
    assert.match(registry?.detail ?? '', /HTTP 503/);
    assert.equal(doctorExitCode(report, false), 0);
  });
});

test('registry reachability is skipped when cargo is unavailable', async () => {
  await withRegistryProject(async (root, path) => {
    const report = await collectDoctorReportAsync(
      optionsWithFetch(path, rejectingFetch()),
      registryAsyncRunner(root, false),
    );
    const registry = findRegistry(report);
    assert.equal(registry?.status, 'skip', 'cargo 가 없으면 경고할 것도 없다');
    assert.match(formatDoctorText(report), /SKIP registry\.reachability/);
  });
});

test('registry reachability probe fetches the crates.io sparse index config', async () => {
  await withRegistryProject(async (root, path) => {
    const urls: string[] = [];
    const recordingFetch: DoctorFetcher = (input) => {
      urls.push(String(input));
      return Promise.reject(new Error('recorded'));
    };
    await collectDoctorReportAsync(
      optionsWithFetch(path, recordingFetch),
      registryAsyncRunner(root),
    );
    assert.ok(
      urls.includes('https://index.crates.io/config.json'),
      `probe must hit the sparse index config, got: ${urls.join(', ')}`,
    );
  });
});

test('native dev target emits neither the wasm notice nor the wasm32 target check', () => {
  withProject(
    {
      'unikit.json': JSON.stringify({
        schema: './generated/schema.json',
        output: './generated',
        node: { rustManifest: './Cargo.toml' },
      }),
      'Cargo.toml': CARGO_TOML,
      'generated/schema.json': '{}\n',
      'generated/.unikit-generated.json': JSON.stringify({
        schemaVersion: 1,
        schemaHash: sha256('{}\n'),
        generatorVersion: cliVersion,
        files: [],
      }),
    },
    (root) => {
      const report = collectDoctorReport(
        options(join(root, 'unikit.json')),
        metadataRunner(root, [
          {
            name: 'app',
            manifest_path: join(root, 'Cargo.toml'),
            targets: [
              { name: 'app', crate_types: ['rlib'] },
              { name: 'generate', kind: ['bin'] },
            ],
          },
        ]),
      );
      assert.ok(
        !report.checks.some((candidate) => candidate.id.startsWith('dev.wasm')),
        'native target must not collect any wasm checks',
      );
    },
  );
});
