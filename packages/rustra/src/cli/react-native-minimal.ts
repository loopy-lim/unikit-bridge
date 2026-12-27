import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { UsageError } from './cli-usage-error.js';

export function minimalTemplate(name: string): string {
  return readFileSync(new URL(`../../native/minimal/${name}`, import.meta.url), 'utf8');
}

export function useMinimalBridge(reactNative: boolean, profile?: string): boolean {
  if (profile !== undefined && (!reactNative || !['minimal', 'full'].includes(profile)))
    throw new UsageError('Use --rn-profile minimal|full with --host react-native.');
  return reactNative && profile !== 'full';
}

export function minimalRust(cargoRange: string) {
  return {
    cargoToml: `[package]
name = "unikit-app"
version = "0.1.0"
edition = "2024"
publish = false
default-run = "unikit-app"

[package.metadata.unikit]
rn-profile = "minimal"

[workspace]

[lib]
crate-type = ["rlib", "staticlib"]

[features]
default = []
text = ["postcard/alloc"]
chunks = ["postcard/alloc"]

[dependencies]
postcard = { version = "1", default-features = false }

[target.'cfg(not(any(target_os = "android", target_os = "ios")))'.dependencies]
unikit-bridge = "${cargoRange}"
serde_json = "1"
serde = { version = "1", features = ["derive"] }

[build-dependencies]
unikit-bridge = "${cargoRange}"
serde_json = "1"

[profile.release]
panic = "unwind"
opt-level = "z"
codegen-units = 1
lto = "fat"
`,
    libRs: `#[cfg(any(target_os = "android", target_os = "ios"))]
mod bridge;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
mod schema;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub use schema::package;
`,
    extraRust: {
      'build.rs': minimalTemplate('build.rs'),
      'src/schema.rs': minimalTemplate('src/schema.rs'),
      'src/commands.rs': minimalTemplate('src/commands.rs'),
      'src/bridge.rs': minimalTemplate('src/bridge.rs'),
    },
    appTs: `import { add } from './generated/index.js';\n\nconsole.log(await add(20, 22));\n`,
  };
}

export function minimalNativeFiles(manifest: string, library: string): Record<string, string> {
  if (!/^[a-zA-Z0-9_]+$/.test(library) || /["$`\\\r\n]/.test(manifest))
    throw new Error('Unsupported minimal React Native library name or Cargo manifest path');
  const files = [
    'StaticFrames.hpp',
    'UnikitBridge.podspec',
    'build.sh',
    'ios/UnikitBridge.mm',
    'android/CMakeLists.txt',
    'android/build-rust-android.sh',
    'android/exports.map',
    'android/install.cpp',
    'android/src/main/java/dev/unikit/bridge/UnikitBridgeModule.kt',
  ];
  return Object.fromEntries(
    files.map((name) => [
      name,
      minimalTemplate(name)
        .replaceAll('unikit_rn_minimal', library)
        .replaceAll('@LIBRARY@', library)
        .replace('@MANIFEST@', manifest),
    ]),
  );
}
