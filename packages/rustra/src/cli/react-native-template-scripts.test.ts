import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { renderGradle } from './react-native-template-android.js';
import { renderAndroidBuild, renderIosBuild } from './react-native-template-scripts.js';

test('iOS strips only the staged release archive', { skip: process.platform === 'win32' }, (t) => {
  const root = mkdtempSync(join(tmpdir(), 'rustra ios '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'ios'));
  const script = join(root, 'ios/build.sh');
  writeFileSync(
    script,
    renderIosBuild({ manifestFromModule: 'Cargo.toml', rustPackage: 'app', rustLibrary: 'app' }),
  );
  writeFileSync(
    join(root, 'cargo'),
    `#!/bin/sh
set -eu
test "$CARGO_BUILD_TARGET" = aarch64-apple-ios
test "$CARGO_PROFILE_RELEASE_OPT_LEVEL" = z
test "$1 $2 $3 $4" = 'rustc --release --crate-type staticlib'
while [ "$1" != --target-dir ]; do shift; done
mkdir -p "$2/$CARGO_BUILD_TARGET/release"
printf original > "$2/$CARGO_BUILD_TARGET/release/libapp.a"
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(root, 'xcrun'),
    `#!/bin/sh
set -eu
if [ "$1" = --find ]; then dirname "$0" | awk -v tool="$2" '{print $0 "/" tool}'; exit; fi
test "$1 $2 $3" = 'strip -S -x'
test -f "$4"
printf stripped > "$4"
`,
    { mode: 0o755 },
  );
  const prefix = 'compiler_builtins-abc.compiler_builtins.def-cgu.';
  writeFileSync(
    join(root, 'llvm-nm'),
    `#!/bin/sh
printf '%s\\n' 'archive.a:app.o: U entry' \
  'archive.a:${prefix}001.rcgu.o: 000 T entry' \
  'archive.a:${prefix}001.rcgu.o: U helper' \
  'archive.a:${prefix}002.rcgu.o: 000 T helper' \
  'archive.a:${prefix}003.rcgu.o: 000 T unused' \
  'archive.a:third_party.o: 000 T unused_native'
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(root, 'ar'),
    `#!/bin/sh
set -eu
test "$*" = '-d archive.a ${prefix}003.rcgu.o'
printf pruned >> "$2"
`,
    { mode: 0o755 },
  );
  execFileSync('sh', [script], {
    env: {
      ...process.env,
      UNIKIT_KEEP_BUILTINS: '0',
      PATH: `${root}:${process.env.PATH}`,
      CARGO_BIN: join(root, 'cargo'),
      UNIKIT_IOS_TARGET: 'aarch64-apple-ios',
      CARGO_PROFILE_RELEASE_OPT_LEVEL: '',
      UNIKIT_PROFILE: 'release',
    },
  });
  const cache = join(root, 'build/target/aarch64-apple-ios/release/libapp.a');
  assert.equal(readFileSync(cache, 'utf8'), 'original');
  assert.equal(readFileSync(join(root, 'ios/rust/lib/libapp.a'), 'utf8'), 'strippedpruned');
});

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
    const ndk = join(root, 'ndk');
    const bin = join(ndk, 'toolchains/llvm/prebuilt/host/bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(ndk, 'source.properties'), '');
    writeFileSync(
      join(bin, 'llvm-strip'),
      `#!/bin/sh
set -eu
test "$1" = --strip-unneeded
test "$2" = -o
test -f "$4"
printf stripped > "$3"
`,
      { mode: 0o755 },
    );
    const cargo = join(root, 'cargo');
    writeFileSync(
      cargo,
      `#!/bin/sh
set -eu
test -f Cargo.toml
test "$1" = ndk
if [ "$UNIKIT_PROFILE" = release ]; then
  test "$4 $5 $6 $7" = 'rustc --release --crate-type staticlib'
  test "$CARGO_PROFILE_RELEASE_LTO" = fat
  test "$CARGO_PROFILE_RELEASE_OPT_LEVEL" = s
  test "$CARGO_PROFILE_RELEASE_CODEGEN_UNITS" = 1
else
  test "$4" = build
fi
while [ "$1" != --target-dir ]; do shift; done
mkdir -p "$2/x86_64-linux-android/$UNIKIT_PROFILE"
printf original > "$2/x86_64-linux-android/$UNIKIT_PROFILE/libapp.a"
`,
      { mode: 0o755 },
    );
    for (const profile of ['release', 'debug']) {
      execFileSync('sh', [script], {
        cwd: android,
        env: {
          ...process.env,
          CARGO_BIN: cargo,
          ANDROID_NDK_HOME: ndk,
          ANDROID_ABIS: 'x86_64-linux-android',
          UNIKIT_PROFILE: profile,
          CARGO_PROFILE_RELEASE_LTO: '',
          CARGO_PROFILE_RELEASE_OPT_LEVEL: '',
          CARGO_PROFILE_RELEASE_CODEGEN_UNITS: '',
        },
      });
      const archive = join(android, 'src/main/cpp/libs/x86_64/libapp.a');
      assert.equal(readFileSync(archive, 'utf8'), profile === 'release' ? 'stripped' : 'original');
    }
  },
);
