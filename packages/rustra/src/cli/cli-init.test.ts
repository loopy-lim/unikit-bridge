import assert from 'node:assert/strict';
import test from 'node:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInit } from './cli-init.js';
import { runAdd } from './cli-add.js';
import { UsageError } from './cli-usage-error.js';
import { readConfigSync } from './config.js';
import {
  INIT_CONFIG_SCHEMA_PATH,
  renderInitProjectFiles,
  templateVersions,
} from './init-template.js';
import { runGenerate } from './cli-generate.js';
import { cliManifest } from './cli-runtime.js';

function withTempDir(fn: (root: string) => void | Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'unikit-init-'));
  return Promise.resolve(fn(root)).finally(() => rmSync(root, { recursive: true, force: true }));
}

/** RN 어댑터 설치 픽스처 — 감사 A11 이후 RN 코드젠은 어댑터 설치(bun install)가
 * 선행해야 loud-fail 하지 않는다. cliManifest 의 range 를 만족하는 버전으로 심는다. */
function seedReactNativeAdapter(project: string): void {
  const version = cliManifest.unikitTemplate.npmRange.replace(/^[~^=]/, '');
  const nativeRoot = join(project, 'node_modules', '@unikit-bridge', 'rustra', 'native');
  for (const file of [
    'android/unikit-jsi-jni.cpp',
    'cpp/UnikitJSIBridge.cpp',
    'cpp/UnikitJSIBridge.hpp',
    'cpp/unikit-codec.hpp',
    'ios/UnikitJSIModule.mm',
  ]) {
    mkdirSync(join(nativeRoot, ...file.split('/').slice(0, -1)), { recursive: true });
    writeFileSync(join(nativeRoot, ...file.split('/')), 'adapter fixture');
  }
  writeFileSync(
    join(project, 'node_modules', '@unikit-bridge', 'rustra', 'package.json'),
    JSON.stringify({ name: '@unikit-bridge/rustra', version }),
  );
}

for (const [host, manifest] of [
  ['node', { packageManager: 'npm@11' }],
  ['bun', { packageManager: 'bun@1.4.0' }],
  ['reactNative', { dependencies: { expo: '*' } }],
  ['reactNative', { dependencies: { 'react-native': '*' } }],
  ['tauri', { devDependencies: { '@tauri-apps/cli': '*' } }],
] as const) {
  test(`add previews ${host} and preserves existing app scripts and files`, async () => {
    await withTempDir(async (root) => {
      const original = JSON.stringify({ ...manifest, scripts: { dev: 'my-dev' } });
      const path = join(root, 'package.json');
      writeFileSync(path, original);
      writeFileSync(join(root, 'Cargo.toml'), 'untouched');
      if (host === 'tauri') {
        mkdirSync(join(root, 'src-tauri'));
        writeFileSync(join(root, 'src-tauri/Cargo.toml'), '');
        writeFileSync(join(root, 'src-tauri/tauri.conf.json'), '{}');
      }
      await runAdd(['--dry-run'], root);
      assert.equal(readFileSync(path, 'utf8'), original);
      assert.equal(existsSync(join(root, 'unikit')), false);
      await runAdd(['--yes', '--skip-setup'], root);
      const config = readConfigSync(join(root, 'unikit.json'));
      assert.ok(config[host]);
      assert.equal(config.codegen?.rustManifest, './unikit/Cargo.toml');
      assert.equal(JSON.parse(readFileSync(path, 'utf8')).scripts.dev, 'my-dev');
      assert.equal(readFileSync(join(root, 'Cargo.toml'), 'utf8'), 'untouched');
      assert.match(readFileSync(join(root, 'unikit/src/commands.rs'), 'utf8'), /fn add/);
      if (host === 'reactNative') {
        assert.match(
          readFileSync(join(root, 'unikit/Cargo.toml'), 'utf8'),
          /rn-profile = "minimal"/,
        );
      } else assert.match(readFileSync(join(root, 'unikit/src/lib.rs'), 'utf8'), /export\(query\)/);
      await assert.rejects(runAdd(['--yes', '--skip-setup'], root), /Refusing/);
    });
  });
}

test('add never follows an existing source symlink or overwrites app-owned generated files', async () => {
  await withTempDir(async (root) => {
    writeFileSync(join(root, 'package.json'), '{}');
    mkdirSync(join(root, 'real'));
    symlinkSync(join(root, 'real'), join(root, 'src'), 'dir');
    await assert.rejects(runAdd(['--yes', '--skip-setup'], root), /regular directory/);
    assert.equal(existsSync(join(root, 'unikit')), false);
  });
  await withTempDir(async (root) => {
    writeFileSync(join(root, 'package.json'), '{}');
    mkdirSync(join(root, 'src/generated'), { recursive: true });
    await assert.rejects(runAdd(['--yes', '--skip-setup'], root), /Refusing/);
    assert.equal(existsSync(join(root, 'unikit')), false);
  });
});

test('runInit refuses to overwrite an existing scaffold and --force replaces it', async () => {
  await withTempDir(async (root) => {
    const project = join(root, 'app');
    await runInit([project]);
    // 2회째 — 존재하는 파일 차단
    await assert.rejects(() => runInit([project]), /Refusing to overwrite.*Cargo\.toml/);
    await assert.rejects(() => runInit([project]), /--force/);
    // --force로 재생성 통과 + 파일이 여전히 유효한 스캐폴드인지
    await runInit([project, '--force']);
    const packageJson = JSON.parse(readFileSync(join(project, 'package.json'), 'utf-8'));
    assert.equal(packageJson.name, 'unikit-app');
    assert.equal(packageJson.scripts.dev, 'rustra dev --config unikit.json');
  });
});

test('runInit does not treat --force-style unknown flags as positionals', async () => {
  await withTempDir(async (root) => {
    // 오타 플래그는 positional로 흡수되지 않고 명확히 에러난다 (arg-parser 통일 계약)
    await assert.rejects(
      () => runInit([join(root, 'x'), '--forcee']),
      /Unknown init option: --forcee[\s\S]*--force/,
    );
  });
});

test('runInit rejects zero or multiple project directories', async () => {
  await withTempDir(async (root) => {
    await assert.rejects(() => runInit([]), /Provide one project directory/);
    await assert.rejects(
      () => runInit([join(root, 'a'), join(root, 'b')]),
      /Provide one project directory/,
    );
  });
});

test('runInit --help exits without creating anything', async () => {
  await withTempDir(async (root) => {
    // help 관례 통일 — 출력은 cli-main, runInit 은 도메인 검증 전에 조용히 돌아온다.
    // positional 이 없어도(또는 여러 개여도) help 가 우선한다.
    await runInit(['--help']);
    await runInit(['-h']);
    await runInit(['--help', join(root, 'a'), join(root, 'b')]);
    assert.equal(readdirSync(root).length, 0);
  });
});

test('existing foreign files unrelated to the scaffold do not block init', async () => {
  await withTempDir(async (root) => {
    const project = join(root, 'app');
    writeFileSync(join(root, 'unrelated.txt'), 'keep me');
    await runInit([project]);
    const fs = await import('node:fs');
    assert.equal(fs.readFileSync(join(root, 'unrelated.txt'), 'utf-8'), 'keep me');
    assert.ok(fs.existsSync(join(project, 'Cargo.toml')));
  });
});

/** 생성된 unikit.json 을 읽어 파싱 — 통합 게이트에서 readConfigSync 검증에 재사용한다. */
function readGeneratedConfig(project: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(project, 'unikit.json'), 'utf-8')) as Record<string, unknown>;
}

test('generated config carries a $schema reference to the shipped schema file', async () => {
  await withTempDir(async (root) => {
    const project = join(root, 'app');
    await runInit([project]);
    const config = readGeneratedConfig(project);
    assert.equal(config.$schema, INIT_CONFIG_SCHEMA_PATH);
    // 참조가 실제로 에디터에서 풀리는지 — 배포 패키지 루트의 스키마 파일과 이름이 일치해야 한다.
    assert.match(INIT_CONFIG_SCHEMA_PATH, /@unikit-bridge\/rustra\/unikit\.schema\.json$/);
    const shippedSchema = fileURLToPath(new URL('../../unikit.schema.json', import.meta.url));
    assert.ok(existsSync(shippedSchema), 'shipped unikit.schema.json must exist');
  });
});

test('node-only detection emits only the node host section and passes full config validation', async () => {
  await withTempDir(async (root) => {
    const project = join(root, 'app');
    await runInit([project]);
    const config = readGeneratedConfig(project);
    assert.deepEqual(config, {
      $schema: INIT_CONFIG_SCHEMA_PATH,
      schema: './generated/schema.json',
      output: './src/generated',
      node: { persistent: true },
    });
    // 통합 게이트 — 생성물이 Task 6의 L1+L2 검증을 통과해야 한다.
    const loaded = readConfigSync(join(project, 'unikit.json'));
    assert.equal(loaded.schema, './generated/schema.json');
  });
});

test('Bun scaffold template selects the FFI host, dependency and native crate entry', () => {
  const hosts = { bun: true, npmRange: cliManifest.unikitTemplate.npmRange, reactNative: false };
  const files = renderInitProjectFiles(templateVersions('0.11.3', '^0.12.0', '^0.11.0'), hosts);
  const config = JSON.parse(files.unikitJson);
  const manifest = JSON.parse(files.packageJson);
  assert.deepEqual(config.bun, {});
  assert.equal(config.node, undefined);
  assert.equal(manifest.dependencies['@unikit-bridge/rustra'], cliManifest.unikitTemplate.npmRange);
  assert.equal(manifest.dependencies['@unikit-bridge/node'], undefined);
  assert.match(files.cargoToml, /crate-type\s*=\s*\["rlib", "cdylib"\]/);
  assert.match(files.libRs, /unikit_bridge::native_entry!\(package\)/);
  assert.match(files.libRs, /OnceLock/);
  assert.match(files.appTs, /import \{ add \} from '\.\/generated\/index\.js'/);
});

test('Node and Bun offer setup/start and demos need only the generated command', () => {
  for (const hosts of [{ reactNative: false }, { bun: true, reactNative: false }]) {
    const files = renderInitProjectFiles(templateVersions('0.11.3', '^0.12.0', '^0.11.0'), hosts);
    const manifest = JSON.parse(files.packageJson);
    assert.equal(manifest.scripts.setup, 'rustra setup --config unikit.json');
    assert.equal(manifest.scripts.start, 'rustra setup --config unikit.json --run --reuse');
    assert.match(files.appTs, /import \{ add \} from '\.\/generated\/index\.js'/);
    assert.match(files.appTs, /await add\(20, 22\)/);
    assert.doesNotMatch(files.appTs, /unikit\./);
  }
});

test('--host bun creates a validated Bun-only config and matching app entry', async () => {
  await withTempDir(async (root) => {
    const project = join(root, 'app');
    await runInit([project, '--host', 'bun']);
    const config = readConfigSync(join(project, 'unikit.json'));
    assert.deepEqual(config.bun, {});
    assert.equal(config.node, undefined);
    assert.equal(config.reactNative, undefined);
    assert.match(readFileSync(join(project, 'src/index.ts'), 'utf8'), /generated\/index\.js/);
  });
});

test('init scaffolds remain standalone when nested inside another Cargo workspace', async () => {
  const { spawnSync } = await import('node:child_process');
  await withTempDir(async (root) => {
    writeFileSync(join(root, 'Cargo.toml'), '[workspace]\nmembers = []\nresolver = "2"\n');
    for (const host of ['node', 'bun', 'react-native']) {
      const project = join(root, 'apps', host);
      await runInit([project, '--host', host]);
      const result = spawnSync(
        'cargo',
        ['metadata', '--no-deps', '--offline', '--format-version', '1'],
        { cwd: project, encoding: 'utf8', timeout: 10_000 },
      );
      assert.equal(result.status, 0, `${result.error ?? ''}\n${result.stderr}`);
      const metadata = JSON.parse(result.stdout);
      assert.equal(realpathSync(metadata.workspace_root), realpathSync(project));
    }
  });
});

test('--host react-native includes the reactNative section and passes full config validation', async () => {
  await withTempDir(async (root) => {
    const project = join(root, 'app');
    await runInit([project, '--host', 'react-native']);
    const config = readGeneratedConfig(project);
    assert.equal(config.$schema, INIT_CONFIG_SCHEMA_PATH);
    assert.deepEqual(config.reactNative, { rustManifest: './Cargo.toml' });
    assert.ok('node' in config, 'node section must stay for the shared scaffold entrypoint');
    const loaded = readConfigSync(join(project, 'unikit.json'));
    assert.deepEqual(loaded.reactNative, { rustManifest: './Cargo.toml' });
  });
});

test('init rejects unknown --host values with the supported list', async () => {
  await withTempDir(async (root) => {
    await assert.rejects(
      () => runInit([join(root, 'x'), '--host', 'unsupported']),
      /Unknown init --host value "unsupported"[\s\S]*node, bun, react-native/,
    );
    // 오타는 closestMatch 관례대로 did-you-mean 을 고린다.
    await assert.rejects(
      () => runInit([join(root, 'x'), '--host', 'reactnative']),
      /Did you mean "react-native"\?/,
    );
  });
});

test('unknown --host is a UsageError (exit-2 contract, closed-enum violation)', async () => {
  // 닫힌 열거 외 값은 arg-parser 의 unknownValueError 와 동일한 exit-2 클래스다
  // (cli-usage-error.ts 헤더 경계 계약). exit 1 로의 되돌림을 잡는 핀.
  await withTempDir(async (root) => {
    await assert.rejects(() => runInit([join(root, 'x'), '--host', 'unsupported']), UsageError);
  });
});

test('--host node suppresses a detected react-native host and says so', async () => {
  const lines: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => lines.push(args.map(String).join(' '));
  try {
    await withTempDir(async (root) => {
      const project = join(root, 'app');
      mkdirSync(project, { recursive: true });
      writeFileSync(
        join(project, 'package.json'),
        JSON.stringify({ dependencies: { 'react-native-fs': '^2.0.0' } }),
      );
      await runInit([project, '--force', '--host', 'node']);
      // 감지를 억제한 오버라이드 분기 고정 — config 는 node-only.
      const config = readGeneratedConfig(project);
      assert.equal(config.reactNative, undefined);
      assert.deepEqual(config.node, { persistent: true });
      // 안내 라인에 오버라이드 표시 — "왜 RN이 빠졌는지"가 한 눈에 보여야 한다.
      const hostLine = lines.find((line) => line.includes('Config host sections'));
      assert.match(hostLine ?? '', /node \(--host\)/);
      assert.doesNotMatch(hostLine ?? '', /react-native/);
    });
  } finally {
    console.log = originalLog;
  }
});

test('Next steps reduce the first call to entering the project, installing and starting', async () => {
  const lines: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => lines.push(args.map(String).join(' '));
  try {
    await withTempDir(async (root) => {
      await runInit([join(root, 'app')]);
    });
  } finally {
    console.log = originalLog;
  }
  const start = lines.findIndex((line) => line.includes('Next steps:'));
  assert.ok(start >= 0, 'Next steps block must be printed');
  const steps = lines
    .slice(start + 1)
    .map((line) => line.trim())
    .filter(Boolean);
  assert.equal(steps.length, 3, 'setup owns the build/codegen sequence');
  assert.match(steps[0]!, /^cd /);
  assert.equal(steps[1], 'bun install');
  assert.equal(steps[2], 'bun run start');
});

test('react-native in the pre-existing package.json dependencies switches detection to RN', async () => {
  await withTempDir(async (root) => {
    const project = join(root, 'app');
    mkdirSync(project, { recursive: true });
    writeFileSync(
      join(project, 'package.json'),
      JSON.stringify({ dependencies: { 'react-native-fs': '^2.0.0' } }),
    );
    // package.json 은 스캐폴드 파일이라 --force 가 필요 — 감지는 덮어쓰기 전 기존 매니페스트를 본다.
    await runInit([project, '--force']);
    const config = readGeneratedConfig(project);
    assert.deepEqual(config.reactNative, { rustManifest: './Cargo.toml' });
    const loaded = readConfigSync(join(project, 'unikit.json'));
    assert.ok(loaded.reactNative, 'detected RN config must pass full config validation');
  });
});

test('unscoped react-native dependency is detected and node-only deps are not', async () => {
  await withTempDir(async (root) => {
    const project = join(root, 'app');
    mkdirSync(project, { recursive: true });
    writeFileSync(
      join(project, 'package.json'),
      JSON.stringify({
        devDependencies: { 'react-native': '0.81.0', '@unikit-bridge/cli': '^0.6.0' },
      }),
    );
    await runInit([project, '--force']);
    assert.ok(readGeneratedConfig(project).reactNative);

    const plain = join(root, 'plain');
    mkdirSync(plain, { recursive: true });
    writeFileSync(
      join(plain, 'package.json'),
      JSON.stringify({ dependencies: { '@react-native/babel-preset': '^1.0.0' } }),
    );
    await runInit([plain, '--force']);
    assert.equal(readGeneratedConfig(plain).reactNative, undefined);
  });
});

test('pre-existing unikit.json still blocks init with the overwrite guidance', async () => {
  await withTempDir(async (root) => {
    const project = join(root, 'app');
    mkdirSync(project, { recursive: true });
    writeFileSync(join(project, 'unikit.json'), '{"schema":"./s.json","output":"./out"}');
    await assert.rejects(() => runInit([project]), /Refusing to overwrite.*unikit\.json/);
    await assert.rejects(() => runInit([project]), /--force/);
    // 기존 config 파일은 init이 절대 손대지 않는다.
    assert.equal(
      readFileSync(join(project, 'unikit.json'), 'utf-8'),
      '{"schema":"./s.json","output":"./out"}',
    );
  });
});

test('a missing schema file gets an actionable hint instead of a raw ENOENT', async () => {
  await withTempDir(async (root) => {
    // ENOENT 랩 계약 — 스키마 부재는 프로젝트 상태 오류라 힌트를 붙이고 exit 1 이다
    // (UsageError 아님 — cli-usage-error.ts 의 exit-2 경계 밖).
    const missing = join(root, 'generated', 'schema.json');
    await assert.rejects(
      () =>
        runGenerate(['--schema', missing, '--output', join(root, 'out')], undefined, {
          quiet: true,
        }),
      (error: unknown) => {
        assert.ok(!(error instanceof UsageError));
        const message = error instanceof Error ? error.message : String(error);
        assert.match(message, /Schema file not found/);
        assert.match(message, /Rust contract probe/);
        assert.match(message, /rustra generate/);
        assert.ok(!/ENOENT/.test(message), 'raw ENOENT must not leak to users');
        return true;
      },
    );
  });
});

/** codegen 게이트용 최소 스키마 — 실제 Rust generate 출력의 필수 형태만 갖춘다. */
function writeMinimalSchema(project: string): void {
  mkdirSync(join(project, 'generated'), { recursive: true });
  writeFileSync(
    join(project, 'generated', 'schema.json'),
    JSON.stringify({
      packageId: 'app.demo',
      commands: [
        {
          name: 'echo',
          inputType: 'EchoInput',
          outputType: 'EchoOutput',
          inputSchema: { type: 'object', properties: { message: { type: 'string' } } },
          outputSchema: { type: 'object', properties: { message: { type: 'string' } } },
        },
      ],
    }),
  );
}

test(
  'RN scaffold passes the real codegen path — staticlib target exists and runGenerate succeeds',
  { timeout: 120_000 },
  async () => {
    await withTempDir(async (root) => {
      const project = join(root, 'app');
      // reactNative 섹션이 있으면 selectReactNativeCargoTarget 이 staticlib 크레이트를 요구한다.
      // 스캐폴드 Cargo.toml 에 [lib] staticlib 이 없던 결함을 잡는 게이트.
      await runInit([project, '--host', 'react-native']);
      const manifest = JSON.parse(readFileSync(join(project, 'package.json'), 'utf-8'));
      assert.equal(
        manifest.dependencies['@unikit-bridge/rustra'],
        cliManifest.unikitTemplate.npmRange,
      );
      assert.match(
        readFileSync(join(project, 'Cargo.toml'), 'utf-8'),
        /crate-type\s*=\s*\["rlib", "staticlib"\]/,
      );
      writeMinimalSchema(project);
      // RN 코드젠 계약 — 어댑터는 bun install 로 먼저 설치돼 있다(감사 A11).
      seedReactNativeAdapter(project);
      // cargo metadata --no-deps (오프라인 OK) → resolveReactNativeScaffold → RN 모듈 렌더까지 전 경로.
      const written = await runGenerate(['--config', join(project, 'unikit.json')], undefined, {
        quiet: true,
      });
      assert.ok(
        written.some((file) => file.endsWith('react-native.ts')),
        `RN scaffold must emit the react-native entry, got: ${written.join(', ')}`,
      );
      assert.ok(written.some((file) => file.endsWith('StaticFrames.hpp')));
      assert.match(
        readFileSync(join(project, 'modules/unikit-bridge/build.sh'), 'utf8'),
        /libunikit_app\.a/,
      );
    });
  },
);

test(
  'node-only scaffold passes the real codegen path — lib target does not break node entries',
  { timeout: 120_000 },
  async () => {
    await withTempDir(async (root) => {
      const project = join(root, 'app');
      await runInit([project]);
      writeMinimalSchema(project);
      const written = await runGenerate(['--config', join(project, 'unikit.json')], undefined, {
        quiet: true,
      });
      const entry = join(project, 'src/generated/node.ts');
      assert.match(
        readFileSync(join(project, 'src/generated/index.ts'), 'utf8'),
        /export \* from '\.\/node\.js'/,
      );
      assert.ok(written.some((file) => file.endsWith('node.ts')));
      assert.match(readFileSync(entry, 'utf8'), /args: \["serve"\],\s+persistent: true/);
      const configPath = join(project, 'unikit.json');
      writeFileSync(configPath, JSON.stringify({ ...readGeneratedConfig(project), node: {} }));
      await runGenerate(['--config', configPath], undefined, { quiet: true });
      assert.match(readFileSync(entry, 'utf8'), /args: \["invoke"\]/);
      assert.doesNotMatch(readFileSync(entry, 'utf8'), /persistent: true/);
      assert.ok(
        !written.some((file) => file.endsWith('react-native.ts')),
        'node-only scaffold must not emit the react-native entry',
      );
    });
  },
);

test(
  'every generated file carries the self-describing header exactly once',
  { timeout: 120_000 },
  async () => {
    await withTempDir(async (root) => {
      const project = join(root, 'app');
      await runInit([project]);
      writeMinimalSchema(project);
      const written = await runGenerate(['--config', join(project, 'unikit.json')], undefined, {
        quiet: true,
      });
      const generatedDir = join(project, 'src', 'generated');
      const files = written.filter((file) => file.endsWith('.ts'));
      assert.ok(files.length >= 5, `expected the full TS surface, got: ${files.join(', ')}`);
      for (const name of files) {
        const content = readFileSync(join(generatedDir, name), 'utf-8');
        const markers = content.split('// ── unikit generated').length - 1;
        assert.equal(markers, 1, `${name} must carry the self-describing header exactly once`);
        assert.match(content, /^\/\/ ── unikit generated/);
        assert.match(content, /Source: schema\.json/);
        assert.match(content, /Regen: {2}rustra codegen --config unikit\.json/);
        assert.match(content, /Stage: {2}/);
        assert.match(content, /DO NOT EDIT/);
      }
    });
  },
);

test(
  'minimal scaffold compiles the same ordinary functions for the schema and static ABI',
  { timeout: 180_000 },
  async () => {
    const { spawnSync } = await import('node:child_process');
    await withTempDir(async (project) => {
      await runInit([project, '--host', 'react-native']);
      const commands = join(project, 'src/commands.rs');
      writeFileSync(
        commands,
        readFileSync(commands, 'utf8').replace(
          '    checked {',
          `    #[unikit::export]
    fn twice(value: i32) -> i32 { value.saturating_mul(2) }
    checked {`,
        ),
      );
      const lib = join(project, 'src/lib.rs');
      writeFileSync(
        lib,
        readFileSync(lib, 'utf8') +
          `
#[cfg(all(test, not(any(target_os = "android", target_os = "ios"))))]
mod bridge;
#[test]
fn same_contract() {
    mod ids { include!(concat!(env!("OUT_DIR"), "/ids.rs")); }
    let package = package();
    assert_eq!(package.invoke_json("add", serde_json::json!([20, 22])).unwrap(), 42);
    assert_eq!(package.invoke_json("twice", serde_json::json!([21])).unwrap(), 42);
    assert_eq!(package.generate_typescript().unwrap().contract_hash, include_str!(concat!(env!("OUT_DIR"), "/contract.hash")));
    for (id, args) in [(ids::add, &[40u8, 44][..]), (ids::twice, &[42][..])] {
        let input = [&id.to_le_bytes()[..], args].concat();
        unsafe {
            let result = bridge::unikit_static_invoke(input.as_ptr(), input.len());
            assert_eq!(std::slice::from_raw_parts(result.data, result.len), [1, 0, 0, 0, 0, 0, 0, 0, 84]);
            bridge::unikit_static_free(result);
        }
    }
}
`,
      );
      const repo = fileURLToPath(new URL('../../../../', import.meta.url));
      const manifest = join(project, 'Cargo.toml');
      await import('node:fs/promises').then(({ appendFile }) =>
        appendFile(
          manifest,
          `\n[patch.crates-io]\n${['unikit-bridge', 'unikit-bridge-macros'].map((name) => `${name} = { path = ${JSON.stringify(join(repo, 'crates', name))} }`).join('\n')}\n`,
        ),
      );
      const result = spawnSync('cargo', ['test', '--lib', '--all-features', '--quiet'], {
        cwd: project,
        encoding: 'utf8',
        timeout: 150_000,
        env: { ...process.env, CARGO_TARGET_DIR: join(repo, 'target/init-smoke') },
      });
      assert.equal(result.status, 0, `${result.error ?? ''}\n${result.stdout}\n${result.stderr}`);
      assert.match(result.stdout, /1 passed/);
    });
  },
);

test(
  'RN scaffold native entry registers its actual FFI package',
  { timeout: 180_000 },
  async () => {
    const { spawnSync } = await import('node:child_process');
    await withTempDir(async (root) => {
      const project = join(root, 'app');
      await runInit([project, '--host', 'react-native', '--rn-profile', 'full']);
      const repo = fileURLToPath(new URL('../../../../', import.meta.url));
      const manifest = join(project, 'Cargo.toml');
      writeFileSync(
        manifest,
        readFileSync(manifest, 'utf8') +
          '\n[patch.crates-io]\n' +
          ['unikit-bridge', 'unikit-bridge-macros']
            .map(
              (name) =>
                `${name} = { path = ${JSON.stringify(join(repo, 'crates', name).replaceAll('\\', '/'))} }`,
            )
            .join('\n') +
          '\n',
      );
      const lib = join(project, 'src/lib.rs');
      writeFileSync(
        lib,
        readFileSync(lib, 'utf8') +
          `
#[test]
fn native_entry_registers_echo() {
    unikit_mobile_init();
    unikit_mobile_init();
    let package = unikit_bridge::ffi::get_package().expect("native entry must register FFI");
    let value = package.invoke_json("echo", serde_json::json!({ "message": "native init" })).unwrap();
    assert_eq!(value["message"], "native init");
}
`,
      );
      const result = spawnSync('cargo', ['test', '--manifest-path', manifest, '--lib', '--quiet'], {
        cwd: project,
        encoding: 'utf8',
        timeout: 150_000,
        env: { ...process.env, CARGO_TARGET_DIR: join(repo, 'target/init-smoke') },
      });
      assert.equal(result.status, 0, `${result.error ?? ''}\n${result.stdout}\n${result.stderr}`);
      assert.match(result.stdout, /1 passed/);
    });
  },
);

for (const host of ['node', 'bun'])
  test(
    `${host} scaffold builds its runtime and executes the generated add function`,
    { timeout: 180_000 },
    async () => {
      const { spawnSync } = await import('node:child_process');
      await withTempDir(async (root) => {
        const project = join(root, 'app');
        const repo = fileURLToPath(new URL('../../../../', import.meta.url));
        await runInit([project, '--host', host]);
        const manifest = join(project, 'Cargo.toml');
        writeFileSync(
          manifest,
          readFileSync(manifest, 'utf8') +
            '\n[patch.crates-io]\n' +
            ['unikit-bridge', 'unikit-bridge-macros']
              .map(
                (name) =>
                  `${name} = { path = ${JSON.stringify(join(repo, 'crates', name).replaceAll('\\', '/'))} }`,
              )
              .join('\n') +
            '\n',
        );
        const adapters = join(project, 'node_modules/@unikit-bridge');
        mkdirSync(adapters, { recursive: true });
        symlinkSync(join(repo, 'packages', 'rustra'), join(adapters, 'rustra'), 'dir');
        const previousTarget = process.env.CARGO_TARGET_DIR;
        process.env.CARGO_TARGET_DIR = join(repo, 'target/init-smoke');
        try {
          for (const args of [
            ['build', '--quiet'],
            ['run', '--quiet', '--bin', 'generate'],
          ]) {
            const result = spawnSync('cargo', [...args, '--manifest-path', manifest], {
              cwd: project,
              encoding: 'utf8',
              timeout: 150_000,
              env: process.env,
            });
            assert.equal(
              result.status,
              0,
              `${result.error ?? ''}\n${result.stdout}\n${result.stderr}`,
            );
          }
          const written = await runGenerate(['--config', join(project, 'unikit.json')], undefined, {
            quiet: true,
          });
          assert.ok(written.some((file) => file.endsWith(`${host}.ts`)));
          assert.ok(!written.some((file) => file.endsWith(host === 'bun' ? 'node.ts' : 'bun.ts')));
          const firstCall = spawnSync('bun', ['src/index.ts'], {
            cwd: project,
            encoding: 'utf8',
            timeout: 5_000,
            env: process.env,
          });
          assert.equal(firstCall.status, 0, `${firstCall.error ?? ''}\n${firstCall.stderr}`);
          assert.equal(firstCall.stdout.trim(), '42');
          if (host === 'node') {
            const { probeNode } = await import('./doctor-transport.js');
            const config = join(project, 'unikit.json');
            const probe = probeNode(config);
            assert.equal(probe.status, 'pass', probe.detail);
            assert.match(probe.summary, /Frame \+ NDJSON; automatic batching supported/);
            const contract = join(project, 'src/generated/contract.ts');
            const original = readFileSync(contract, 'utf8');
            writeFileSync(contract, 'stale');
            assert.equal(probeNode(config).status, 'fail');
            writeFileSync(contract, original);
            const batch = spawnSync(
              'bun',
              [
                '-e',
                `
            import assert from 'node:assert/strict';
            import { echo, unikit } from './src/generated/node.ts';
            import { createNodeBootstrap } from '@unikit-bridge/rustra/node';
            import { GENERATED_CONTRACT_HASH } from './src/generated/contract.ts';
            import { addCodec } from './src/generated/frame-codecs.ts';
            const reply = Uint8Array.of(1, 0, 0, 0, 0, 0, 0, 0, 84, 128);
            assert.throws(() => addCodec.decode(reply, true), /unexpected response length/);
            assert.equal(addCodec.decode(reply).result, 42);
            assert.equal(addCodec.decode(reply.subarray(0, 9), true).result, 42);
            try {
              const buffered = { message: '가'.repeat(180) };
              assert.deepEqual(await echo(buffered), buffered);
              const mixed = await Promise.allSettled([
                echo({ message: 'before' }), echo({ message: 42 }), echo({ message: 'after' }),
              ]);
              assert.deepEqual(mixed[0], { status: 'fulfilled', value: { message: 'before' } });
              assert.equal(mixed[1].status, 'rejected');
              assert.equal(mixed[1].reason.code, 'command.invalid_args');
              assert.deepEqual(mixed[2], { status: 'fulfilled', value: { message: 'after' } });
              const engine = await unikit.ready();
              assert.equal(engine.supports.batch, 'single-crossing');
              assert.equal((await engine.invoke('__unikit_capabilities')).autoBatch, 'settled-v1');
              const entries = ['first', '둘째', 'last'].map(message => ({ command: echo.commandId, args: { message } }));
              assert.deepEqual(await engine.invokeBatch(entries), entries.map(entry => entry.args));
              await assert.rejects(engine.invokeBatch([{ command: 'echo', args: null }, { command: 'missing' }]),
                error => error.code === 'command.invalid_args');
              for (const message of [JSON.rawJSON('1e400'), JSON.rawJSON('"\\\\uD800"')]) {
                const [before, , after] = await Promise.all([
                  echo({ message: 'first' }),
                  assert.rejects(echo({ message }), { code: 'command.invalid_args' }),
                  echo({ message: 'last' }),
                ]);
                assert.deepEqual([before.message, after.message], ['first', 'last']);
              }
              const invalid = { message: String.fromCharCode(0xd800) };
              const [, valid] = await Promise.all([
                assert.rejects(echo(invalid), { code: 'command.invalid_args' }),
                echo({ message: 'still ready' }),
                assert.rejects(engine.invokeBatch([{ command: echo.commandId, args: invalid }]),
                  { code: 'command.invalid_args' }),
              ]);
              assert.deepEqual(valid, { message: 'still ready' });
              const fallback = createNodeBootstrap({
                binaryName: 'unikit-app', persistent: true, contractHash: GENERATED_CONTRACT_HASH,
                commandCandidates: [process.env.CARGO_TARGET_DIR + '/debug/unikit-app' + (process.platform === 'win32' ? '.exe' : '')],
              });
              try {
                const large = { message: '가'.repeat(6 * 1024 * 1024) };
                for (const client of [engine, await fallback.ready()]) {
                  const [, next] = await Promise.all([
                    assert.rejects(client.invoke('echo', large), { code: 'payload.too_large' }),
                    client.invoke('add', [20, 22]),
                  ]);
                  assert.equal(next, 42);
                }
              } finally { fallback.dispose(); }
            } finally { unikit.dispose(); }
          `,
              ],
              { cwd: project, encoding: 'utf8', timeout: 5_000 },
            );
            assert.equal(batch.status, 0, `${batch.error ?? ''}\n${batch.stderr}`);
          }
        } finally {
          if (previousTarget === undefined) delete process.env.CARGO_TARGET_DIR;
          else process.env.CARGO_TARGET_DIR = previousTarget;
        }
      });
    },
  );
