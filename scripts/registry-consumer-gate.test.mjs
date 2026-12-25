import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { pinCargoVersions } from './registry-consumer/fixture.mjs';

import {
  assertCargoProvenance,
  assertExactNpmProvenance,
  assertNoConsumerContamination,
  assertPhaseOutput,
  parseCliArgs,
  prepareRegistryFixture,
  runOrderedSteps,
  runRegistryConsumerGate,
  validateVersionManifest,
} from './registry-consumer-gate.mjs';

const NPM = {
  '@unikit-bridge/rustra': '0.10.0',
};
const RUST = {
  'unikit-bridge': '0.10.0',
  'unikit-bridge-macros': '0.10.0',
};

function scratch(prefix = 'unikit-registry-gate-test-') {
  const root = mkdtempSync(join(tmpdir(), prefix));
  return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

function writeJson(path, value) {
  mkdirSync(resolve(path, '..'), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function seedNpmConsumer(root, { mismatchVersion } = {}) {
  writeJson(join(root, 'package.json'), { private: true, dependencies: NPM });
  const packages = { '': { dependencies: NPM } };
  for (const [name, version] of Object.entries(NPM)) {
    const installed =
      mismatchVersion && name === '@unikit-bridge/rustra' ? mismatchVersion : version;
    const packageDir = join(root, 'node_modules', ...name.split('/'));
    writeJson(join(packageDir, 'package.json'), { name, version: installed });
    packages[`node_modules/${name}`] = {
      version: installed,
      resolved: `https://registry.npmjs.org/${name.replaceAll('/', '%2f')}/-/${name.split('/')[1]}-${installed}.tgz`,
      integrity: 'sha512-fixture',
    };
  }
  writeJson(join(root, 'package-lock.json'), {
    name: 'registry-consumer',
    lockfileVersion: 3,
    packages,
  });
}

function cargoMetadata({ mismatch = false, pathDependency = false } = {}) {
  return {
    packages: [
      {
        name: 'registry-consumer',
        version: '0.1.0',
        source: null,
        manifest_path: '/tmp/registry-consumer/Cargo.toml',
      },
      ...Object.entries(RUST).map(([name, version]) => ({
        name,
        version: mismatch && name === 'unikit-bridge' ? '0.9.0' : version,
        source:
          pathDependency && name === 'unikit-bridge'
            ? null
            : 'registry+https://github.com/rust-lang/crates.io-index',
        manifest_path: pathDependency
          ? `/tmp/external/${name}/Cargo.toml`
          : `/cargo/registry/src/${name}-${version}/Cargo.toml`,
      })),
    ],
  };
}

const CARGO_LOCK = `version = 4

[[package]]
name = "registry-consumer"
version = "0.1.0"

[[package]]
name = "unikit-bridge"
version = "0.10.0"
source = "registry+https://github.com/rust-lang/crates.io-index"
checksum = "aaa"

[[package]]
name = "unikit-bridge-macros"
version = "0.10.0"
source = "registry+https://github.com/rust-lang/crates.io-index"
checksum = "bbb"

`;

test('CLI accepts one absolute --output and rejects malformed or unknown options', () => {
  assert.deepEqual(parseCliArgs(['--output', '/tmp/registry/receipt.json']), {
    outputPath: '/tmp/registry/receipt.json',
  });
  assert.throws(() => parseCliArgs([]), /--output/);
  assert.throws(() => parseCliArgs(['--output', 'relative.json']), /absolute/);
  assert.throws(() => parseCliArgs(['--wat', 'x', '--output', '/tmp/r.json']), /unknown option/);
  assert.throws(
    () => parseCliArgs(['--output', '/tmp/a.json', '--output', '/tmp/b.json']),
    /exactly once/,
  );
});

test('version manifest requires exact semver pins and the three named phases', () => {
  assert.doesNotThrow(() =>
    validateVersionManifest({
      schemaVersion: 2,
      npm: NPM,
      hosts: { '@unikit-bridge/rustra': '0.10.0' },
      phases: {
        baseline: RUST,
        candidate: {
          ...RUST,
          'unikit-bridge': '0.10.1',
          'unikit-bridge-macros': '0.10.1',
        },
        rollback: RUST,
      },
    }),
  );
  assert.throws(
    () =>
      validateVersionManifest({
        schemaVersion: 2,
        npm: { ...NPM, '@unikit-bridge/rustra': '^0.10.0' },
        phases: { baseline: RUST, candidate: RUST, rollback: RUST },
      }),
    /exact version/,
  );
});

test('contamination scan rejects package overrides and workspace/file/git npm dependencies', () => {
  const variants = [
    { overrides: { '@unikit-bridge/rustra': 'file:../node' } },
    { dependencies: { '@unikit-bridge/rustra': 'workspace:*' } },
    { dependencies: { '@unikit-bridge/rustra': 'file:../node' } },
    { dependencies: { '@unikit-bridge/rustra': 'git+https://example.invalid/node.git' } },
  ];
  for (const extra of variants) {
    const { root, cleanup } = scratch();
    try {
      writeJson(join(root, 'package.json'), { private: true, ...extra });
      writeFileSync(
        join(root, 'Cargo.toml'),
        '[package]\nname="registry-consumer"\nversion="0.1.0"\n',
      );
      assert.throws(() => assertNoConsumerContamination(root), /contamination/);
    } finally {
      cleanup();
    }
  }
});

test('contamination scan accepts only the CLI-compatible caret for the requested npm line', () => {
  const { root, cleanup } = scratch();
  try {
    writeJson(join(root, 'package.json'), {
      private: true,
      dependencies: {
        '@unikit-bridge/rustra': '^0.10.0',
      },
    });
    writeFileSync(
      join(root, 'Cargo.toml'),
      '[package]\nname="registry-consumer"\nversion="0.1.0"\n',
    );
    assert.doesNotThrow(() => assertNoConsumerContamination(root, { expectedNpm: NPM }));
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    manifest.dependencies['@unikit-bridge/rustra'] = '^0.10.1';
    writeJson(join(root, 'package.json'), manifest);
    assert.throws(
      () => assertNoConsumerContamination(root, { expectedNpm: NPM }),
      /unsupported version spec.*\^0\.10\.1/,
    );
  } finally {
    cleanup();
  }
});

test('contamination scan enforces =version pins through brace-form Cargo specs', () => {
  const cases = [
    ['unikit-bridge = { version = "=0.10.0", features = ["tauri"] }', null],
    ['unikit-bridge = { version = "^0.10.0", features = ["tauri"] }', /not pinned with =version/],
    ['unikit-bridge = { features = ["tauri"] }', /declares no version pin/],
  ];
  for (const [dependency, rejection] of cases) {
    const { root, cleanup } = scratch();
    try {
      writeJson(join(root, 'package.json'), { private: true });
      writeFileSync(
        join(root, 'Cargo.toml'),
        `[package]\nname="registry-consumer"\nversion="0.1.0"\n[dependencies]\n${dependency}\n`,
      );
      if (rejection) assert.throws(() => assertNoConsumerContamination(root), rejection);
      else assert.doesNotThrow(() => assertNoConsumerContamination(root));
    } finally {
      cleanup();
    }
  }
});

test('contamination scan rejects Cargo patch, path and git dependencies', () => {
  for (const dependency of [
    'unikit-bridge = { path = "../unikit-bridge" }',
    'unikit-bridge = { git = "https://example.invalid/unikit-bridge" }',
    '[patch.crates-io]\nunikit-bridge = { path = "../unikit-bridge" }',
  ]) {
    const { root, cleanup } = scratch();
    try {
      writeJson(join(root, 'package.json'), { private: true });
      writeFileSync(
        join(root, 'Cargo.toml'),
        `[package]\nname="registry-consumer"\nversion="0.1.0"\n[dependencies]\n${dependency}\n`,
      );
      assert.throws(() => assertNoConsumerContamination(root), /contamination/);
    } finally {
      cleanup();
    }
  }
});

test('contamination scan permits ordinary Cargo target path keys from the real scaffold shape', () => {
  const { root, cleanup } = scratch();
  try {
    writeJson(join(root, 'package.json'), { private: true, dependencies: NPM });
    writeFileSync(
      join(root, 'Cargo.toml'),
      `[package]\nname="registry-consumer"\nversion="0.1.0"\n\n[dependencies]\nunikit-bridge = "=0.10.0"\nunikit-bridge-macros = "=0.10.0"\n\n[[bin]]\nname = "generate"\npath = "src/bin/generate.rs"\n`,
    );
    assert.doesNotThrow(() => assertNoConsumerContamination(root));
  } finally {
    cleanup();
  }
});

test('contamination scan rejects installed Unikit package symlinks', () => {
  const { root, cleanup } = scratch();
  try {
    writeJson(join(root, 'package.json'), { private: true, dependencies: NPM });
    writeFileSync(
      join(root, 'Cargo.toml'),
      '[package]\nname="registry-consumer"\nversion="0.1.0"\n',
    );
    mkdirSync(join(root, 'node_modules', '@unikit-bridge'), { recursive: true });
    const external = mkdtempSync(join(tmpdir(), 'unikit-registry-external-'));
    symlinkSync(external, join(root, 'node_modules', '@unikit-bridge', 'rustra'), 'dir');
    try {
      assert.throws(() => assertNoConsumerContamination(root), /symlink/);
    } finally {
      rmSync(external, { recursive: true, force: true });
    }
  } finally {
    cleanup();
  }
});

test('npm provenance proves exact installed versions and registry tarball sources', () => {
  const { root, cleanup } = scratch();
  try {
    seedNpmConsumer(root);
    const proof = assertExactNpmProvenance(root, NPM);
    assert.equal(proof['@unikit-bridge/rustra'].version, '0.10.0');
    assert.match(proof['@unikit-bridge/rustra'].resolved, /^https:\/\/registry\.npmjs\.org\//);
    assert.equal(proof['@unikit-bridge/rustra'].integrity, 'sha512-fixture');
  } finally {
    cleanup();
  }
});

test('npm provenance rejects a resolved version mismatch', () => {
  const { root, cleanup } = scratch();
  try {
    seedNpmConsumer(root, { mismatchVersion: '0.9.0' });
    assert.throws(
      () => assertExactNpmProvenance(root, NPM),
      /@unikit-bridge\/rustra.*0\.9\.0.*0\.10\.0/,
    );
  } finally {
    cleanup();
  }
});

test('npm provenance rejects a newer patch resolved through the allowed caret', () => {
  const { root, cleanup } = scratch();
  try {
    seedNpmConsumer(root, { mismatchVersion: '0.10.1' });
    assert.throws(
      () => assertExactNpmProvenance(root, NPM),
      /@unikit-bridge\/rustra.*0\.10\.1.*0\.10\.0/,
    );
  } finally {
    cleanup();
  }
});

test('Cargo provenance allows only the root consumer without registry source', () => {
  const proof = assertCargoProvenance({
    metadata: cargoMetadata(),
    lockText: CARGO_LOCK,
    expected: RUST,
    consumerManifestPath: '/tmp/registry-consumer/Cargo.toml',
  });
  assert.equal(proof['unikit-bridge'].version, '0.10.0');
  assert.equal(proof['unikit-bridge'].checksum, 'aaa');
  assert.throws(
    () =>
      assertCargoProvenance({
        metadata: cargoMetadata({ pathDependency: true }),
        lockText: CARGO_LOCK,
        expected: RUST,
        consumerManifestPath: '/tmp/registry-consumer/Cargo.toml',
      }),
    /non-registry Cargo source/,
  );
});

test('Cargo provenance canonicalizes the root manifest path but still rejects another path package', () => {
  const { root, cleanup } = scratch();
  const actual = join(root, 'actual');
  const alias = join(root, 'alias');
  try {
    mkdirSync(actual, { recursive: true });
    writeFileSync(join(actual, 'Cargo.toml'), '[package]\nname="registry-consumer"\n');
    symlinkSync(actual, alias, 'dir');
    const metadata = cargoMetadata();
    metadata.packages[0].manifest_path = join(actual, 'Cargo.toml');
    assert.doesNotThrow(() =>
      assertCargoProvenance({
        metadata,
        lockText: CARGO_LOCK,
        expected: RUST,
        consumerManifestPath: join(alias, 'Cargo.toml'),
      }),
    );
    metadata.packages.push({
      name: 'local-helper',
      version: '0.1.0',
      source: null,
      manifest_path: join(root, 'local-helper', 'Cargo.toml'),
    });
    assert.throws(
      () =>
        assertCargoProvenance({
          metadata,
          lockText: CARGO_LOCK,
          expected: RUST,
          consumerManifestPath: join(alias, 'Cargo.toml'),
        }),
      /local-helper.*non-registry Cargo source/,
    );
  } finally {
    cleanup();
  }
});

test('Cargo provenance rejects a custom registry even when Cargo labels it registry+', () => {
  const metadata = cargoMetadata();
  metadata.packages.find((pkg) => pkg.name === 'unikit-bridge').source =
    'registry+https://packages.example.invalid/index';
  assert.throws(
    () =>
      assertCargoProvenance({
        metadata,
        lockText: CARGO_LOCK,
        expected: RUST,
        consumerManifestPath: '/tmp/registry-consumer/Cargo.toml',
      }),
    /crates\.io/,
  );
});

test('registry upgrades and rollbacks keep the JsonSchema trait aligned with the bridge', () => {
  const { root, cleanup } = scratch();
  try {
    const path = join(root, 'Cargo.toml');
    writeFileSync(path, '[dependencies]\nschemars = "0.8"\n');
    for (const [version, expected] of [['0.14.0', '1.2.3'], ['0.13.0', '0.8']]) {
      pinCargoVersions(root, { 'unikit-bridge': version, 'unikit-bridge-macros': version });
      assert.ok(readFileSync(path, 'utf8').includes(`schemars = "${expected}"`));
    }
  } finally {
    cleanup();
  }
});

test('registry fixture pins all Unikit crates and exports the cdylib native entry', () => {
  const { root, cleanup } = scratch();
  try {
    writeJson(join(root, 'package.json'), {
      private: true,
      dependencies: { '@unikit-bridge/rustra': '^0.10.0' },
    });
    writeJson(join(root, 'unikit.json'), {
      schema: './generated/schema.json',
      output: './src/generated',
      node: {},
    });
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(
      join(root, 'Cargo.toml'),
      `[package]\nname="registry-consumer"\nversion="0.1.0"\n\n[dependencies]\nunikit = "^0.10.0"\nunikit-bridge-macros = "^0.10.0"\n\n[[bin]]\nname="generate"\npath="src/bin/generate.rs"\n`,
    );
    writeFileSync(
      join(root, 'src', 'lib.rs'),
      `use unikit_bridge::prelude::*;\n\n#[derive(serde::Serialize, serde::Deserialize, schemars::JsonSchema)]\npub struct EchoInput { pub message: String }\n#[derive(serde::Serialize, serde::Deserialize, schemars::JsonSchema)]\npub struct EchoOutput { pub message: String }\n#[unikit_bridge::command]\nfn echo(input: EchoInput) -> Result<EchoOutput> { Ok(EchoOutput { message: input.message }) }\npub fn package() -> Package { Package::builder("app.demo").command_fn(echo).build() }\n`,
    );
    prepareRegistryFixture(root, {
      schemaVersion: 2,
      npm: NPM,
      hosts: { '@unikit-bridge/rustra': '0.10.0' },
      phases: {
        baseline: RUST,
        candidate: { 'unikit-bridge': '0.10.1', 'unikit-bridge-macros': '0.10.1' },
        rollback: RUST,
      },
    });
    const cargo = readFileSync(join(root, 'Cargo.toml'), 'utf8');
    const lib = readFileSync(join(root, 'src', 'lib.rs'), 'utf8');
    assert.match(cargo, /unikit-bridge-macros = "=0\.10\.0"/);
    assert.match(cargo, /crate-type = \["rlib", "cdylib"\]/);
    assert.match(lib, /unikit_bridge::native_entry!\(package\);/);
    assert.match(
      lib,
      /pub fn package\(\) -> Package \{\s*let package = Package::builder\("app\.demo"\)\.command_fn\(echo\)\.command_fn\(fail_echo\)\.build\(\);\s*package\.register_ffi\(\);\s*package\s*\}/,
    );
    assert.doesNotMatch(lib, /Package::builder\("app\.demo"\)\s*let package/);
    assert.match(
      readFileSync(join(root, 'package.json'), 'utf8'),
      /"@unikit-bridge\/rustra": "0\.10\.0"/,
    );
    assert.doesNotThrow(() => assertNoConsumerContamination(root, { expectedNpm: NPM }));
  } finally {
    cleanup();
  }
});

test('Cargo provenance rejects a resolved version mismatch', () => {
  assert.throws(
    () =>
      assertCargoProvenance({
        metadata: cargoMetadata({ mismatch: true }),
        lockText: CARGO_LOCK,
        expected: RUST,
        consumerManifestPath: '/tmp/registry-consumer/Cargo.toml',
      }),
    /unikit.*0\.9\.0.*0\.10\.0/,
  );
});

test('ordered runner aborts at first error and retains raw logs including spawn diagnostics', async () => {
  const { root, cleanup } = scratch();
  const ran = [];
  try {
    const result = await runOrderedSteps({
      logDir: root,
      steps: [{ name: 'first' }, { name: 'broken' }, { name: 'never' }],
      runner: async (step) => {
        ran.push(step.name);
        if (step.name === 'broken') {
          const error = new Error('spawn cargo ENOENT');
          error.code = 'ENOENT';
          throw error;
        }
        return { status: 0, stdout: 'ok', stderr: '' };
      },
    });
    assert.equal(result.ok, false);
    assert.deepEqual(ran, ['first', 'broken']);
    assert.equal(result.steps.at(-1).name, 'broken');
    assert.match(result.error.message, /spawn cargo ENOENT/);
    assert.match(readFileSync(result.steps.at(-1).rawLogPath, 'utf8'), /ENOENT/);
  } finally {
    cleanup();
  }
});

test('phase output verification checks the added field and rollback equality', () => {
  const baseline = {
    contractHash: 'abc',
    node: { message: 'hello', repeat: 3 },
    bun: { message: 'hello', repeat: 3 },
  };
  assert.doesNotThrow(() => assertPhaseOutput({ phase: 'candidate', output: baseline, baseline }));
  assert.throws(
    () =>
      assertPhaseOutput({
        phase: 'rollback',
        output: { ...baseline, bun: { message: 'hello' } },
        baseline,
      }),
    /repeat/,
  );
  assert.throws(
    () =>
      assertPhaseOutput({
        phase: 'rollback',
        output: { ...baseline, contractHash: 'different' },
        baseline,
      }),
    /rollback contract hash/,
  );
});

test('gate writes a receipt on executor failure and points to retained logs', async () => {
  const { root, cleanup } = scratch();
  try {
    const outputPath = join(root, 'artifacts', 'receipt.json');
    const result = await runRegistryConsumerGate({
      outputPath,
      execute: async ({ logDir }) => {
        mkdirSync(logDir, { recursive: true });
        const rawLogPath = join(logDir, 'prepare.log');
        writeFileSync(rawLogPath, 'registry unavailable\n');
        const error = new Error('registry unavailable');
        error.step = { name: 'prepare', rawLogPath };
        throw error;
      },
    });
    assert.equal(result.ok, false);
    const receipt = JSON.parse(readFileSync(outputPath, 'utf8'));
    assert.equal(receipt.ok, false);
    assert.equal(receipt.failure.step, 'prepare');
    assert.equal(readFileSync(receipt.failure.rawLogPath, 'utf8'), 'registry unavailable\n');
  } finally {
    cleanup();
  }
});

test('CLI writes a failure receipt and exits 1 for an unknown option', () => {
  const { root, cleanup } = scratch();
  try {
    const outputPath = join(root, 'receipt.json');
    const result = spawnSync(
      process.execPath,
      [resolve('scripts/registry-consumer-gate.mjs'), '--output', outputPath, '--unknown'],
      { encoding: 'utf8' },
    );
    assert.equal(result.status, 1);
    const receipt = JSON.parse(readFileSync(outputPath, 'utf8'));
    assert.equal(receipt.ok, false);
    assert.match(receipt.failure.message, /unknown option/);
    assert.match(result.stderr, /receipt:/);
  } finally {
    cleanup();
  }
});
