import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { renderGradle } from './react-native-template-android.js';
import { renderAndroidBuild } from './react-native-template-scripts.js';

test('Rust and CMake builds track the same selected ABIs and archive outputs', () => {
  const gradle = renderGradle({
    adapterFromAndroid: '../adapter',
    generatedFromAndroid: '../generated',
    manifestFromModule: '../Cargo.toml',
    rustLibrary: 'app',
  });
  assert.match(gradle, /findProperty\("reactNativeArchitectures"\)/);
  assert.match(gradle, /abiFilters.addAll\(rustAbis\)/);
  assert.match(gradle, /inputs.property\("abis", rustAbis\)/);
  assert.ok(gradle.includes('new File(rustLibsDir, "$it/libapp.a")'));
  assert.ok(gradle.includes('environment "ANDROID_ABIS", rustAbis.collect'));
});

test(
  'cargo ndk runs from the Rust crate outside the Android project',
  { skip: process.platform === 'win32' },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'rustra android '));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const android = join(root, 'module', 'android');
    mkdirSync(android, { recursive: true });
    mkdirSync(join(root, 'rust core'));
    writeFileSync(join(root, 'rust core', 'Cargo.toml'), '');
    const script = join(android, 'build.sh');
    writeFileSync(
      script,
      renderAndroidBuild({
        manifestFromModule: '../rust core/Cargo.toml',
        rustPackage: 'app',
        rustLibrary: 'app',
      }),
    );
    const cargo = join(root, 'cargo');
    writeFileSync(
      cargo,
      `#!/bin/sh
set -eu
test -f Cargo.toml
test "$1" = ndk
while [ "$1" != --target-dir ]; do shift; done
mkdir -p "$2/x86_64-linux-android/release"
touch "$2/x86_64-linux-android/release/libapp.a"
`,
      { mode: 0o755 },
    );
    execFileSync('sh', [script], {
      cwd: android,
      env: {
        ...process.env,
        CARGO_BIN: cargo,
        ANDROID_ABIS: 'x86_64-linux-android',
        UNIKIT_PROFILE: 'release',
      },
    });
  },
);
