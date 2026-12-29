English | [한국어](./react-native-setup.ko.md)

# React Native Setup Guide

Unikit uses the same generated native package for Expo development builds and
bare React Native. You do not edit the app's Podfile, Gradle settings,
`MainApplication`, or CMake by hand.

## New projects: minimal by default

`rustra add --host react-native` (first integration into an existing RN app) and `rustra init my-app --host react-native` generate `minimal`. Running `setup` or `codegen` does not convert existing UniKit projects. `add` puts the crate in `unikit/`; `init` puts it at the root. Define public functions in the crate's `src/commands.rs`. Start with `add(20, 22)`. Ordinary Rust panics return `internal` and subsequent calls can proceed.

In the 0.18 minimal template, add `#[unikit::export]` and a plain synchronous function inside `exports!` in `src/commands.rs`. Use the `checked` block for functions returning `Ok(value)` or `Err((code, message))`. The new `add` saturates at the i32 bounds. Regeneration alone does not replace an older `commands!` block or its `math.overflow` behavior. The new batch path also needs the new Rust `bridge.rs` and `schema.rs`. Generate a separate project and port the changes rather than overwriting your app.

In `Cargo.toml` under `[features]`, change `default = []` to e.g. `default = ["text", "chunks"]`. `text` adds `echoText`; `chunks` adds `echoChunk` and supports 64 KiB pieces. Gate your own functions inside `checked` with `#[cfg(feature = "name")]`. After changes, run `rustra setup` to regenerate the contract, repeat native preparation and rebuild the app. Do not update JS alone.

```ts
import { forEachChunk } from '@unikit-bridge/rustra/react-native';
import { echoChunk } from './generated/react-native';

await forEachChunk(
  bytes,
  async (chunk, offset) => {
    const result = await echoChunk(chunk);
    await writeAt(offset, result);
  },
  { signal },
);
```

`bytes` is an in-memory `Uint8Array`, `writeAt` is your sink and `signal` is an optional `AbortSignal`. Cancellation takes effect between chunks and while waiting. Starting in 0.18, the default `frameBudgetMs: 4` yields before the next chunk when the budget has been spent. Use `0` to yield between every pair of chunks. A synchronous call cannot be interrupted. Avoid sending one giant frame or queuing all chunks with `Promise.all`. [Verification example](../../examples/rn-minimal/README.md)

For events, channels, async workers or runtime permission policies, pass `--rn-profile full` at creation. The rest of this guide covers manually configuring the full bridge.

## 1. Prepare the Rust crate

Build the static library the mobile app links against, and export package
initialization as a one-liner.

```toml
[lib]
crate-type = ["rlib", "staticlib"]
```

```rust
use unikit_bridge::prelude::*;

pub fn app_package() -> Package {
    unikit_bridge::build!("app.example", add_numbers).done()
}

unikit_bridge::native_entry!(app_package);
```

`native_entry!` creates the platform-neutral `unikit_mobile_init` ABI and, on
Apple platforms, registers the package automatically at library load time. You
never copy app-specific function names into C++.

## 2. App configuration

A typical single-crate app only needs `reactNative: {}`.

```json
{
  "schema": "./generated/schema.json",
  "output": "./generated",
  "codegen": {
    "rustManifest": "./Cargo.toml",
    "rustBinary": "generate"
  },
  "reactNative": {}
}
```

If the Cargo workspace has multiple staticlib crates, narrow the manifest down
to the app crate.

```json
{
  "schema": "./generated/schema.json",
  "output": "./generated",
  "reactNative": {
    "rustManifest": "../native/Cargo.toml"
  }
}
```

Add `rustPackage` only when the manifest itself points at multiple packages.
The library target name is inferred from Cargo metadata, so `rustLibrary` is
usually unnecessary.

## 3. Generation and installation

Add the dependencies with Bun 1.4 or later, then run setup:

```bash
bun add @unikit-bridge/rustra@0.18.0
bunx --bun rustra setup --config unikit.json
```

Setup generates the clients and local native module, installs dependencies, and
builds the Rust core. It adds `unikit:ios` / `unikit:android` preparation scripts
while preserving existing app scripts. If setup fails, fix the reported error
and rerun the printed setup command. Installation respects the project's
`packageManager` or lockfile.

Prepare only the platform you use, then launch with the app's existing React
Native or Expo command:

```bash
bun run unikit:ios      # Prepare iOS Pods
# bun run unikit:android  # Build an Android debug APK
```

These scripts do not install or launch the app. If an existing customized script
conflicts, use the preparation command printed by setup. RN-only apps use setup
without `--run`; `--run` executes a Node/Bun project's `demo` script.
Update the JS packages and native Unikit 0.13.1 together, then rebuild the app.
Setup success, registry publication and command results on a simulator/device
are separate checks.

By default, generation produces the following layout.

```text
generated/
  react-native.ts
  commands.ts
  frame-registry.ts
modules/unikit-bridge/
  package.json
  react-native.config.js
  UnikitBridge.podspec
  ios/
  android/
  generated/
```

If the `@unikit-bridge/generated-react-native` workspace dependency in `package.json`
points somewhere else, the generator fails instead of overwriting. This
fail-closed behavior prevents accidental collisions with an existing package.

## 4. App code

```ts
import { addNumbers } from './generated/react-native';

const result = await addNumbers({ a: 1, b: 2 });
```

The first call performs native install, contract verification, and fast engine
configuration exactly once. After a reload it reinstalls into the new
JavaScript runtime, and concurrent first calls share a single bootstrap.
A JavaScript reload reinstalls the engine but cannot repair native drift: if the
native side changed (static archive, JSI symbols, generated codecs), rebuild the
native app, then dispose and remount before calling again.

## 5. bare React Native

Make sure the React Native CLI can find the generated module's iOS Podspec and
Android source directory.

```bash
bunx --bun react-native config
cd ios && pod install
```

Then rebuild the app as usual. A Metro reload alone does not pick up static
archive or JSI symbol changes.

The `examples/react-native-bare-calculator` fixture in this repository
validates TypeScript and autolinking on both platforms with RN 0.81, without
the Expo package.

## 6. Expo

Expo Go cannot include arbitrary JSI native modules, so a development build is
required.

```bash
bunx --bun expo prebuild --platform ios --no-install
bunx --bun expo run:ios
```

The generated module uses React Native autolinking, so no Expo module config
or manual Podfile declaration is needed.

## 7. Verification

```bash
bun run typecheck
bunx --bun react-native config
```

The repository examples provide these additional gates.

```bash
cd examples/react-native-calculator
bun run codegen
bun run test
bun run test:cpp-codec
bun run verify:native:android
bun run verify:native:ios
```

CI verifies `libunikit_bridge.so` in the Android Release APK and the iOS
Release workspace link after a clean Expo prebuild. Because build/link success
is independent of running on a real device, you should also verify generated
command results on a simulator/device before a product release.

## Collision Avoidance Contract

- JS package: `@unikit-bridge/generated-react-native`
- native module: `UnikitBridge`
- Android namespace: `dev.unikit.bridge`
- Android library: `unikit_bridge`
- stable Rust initializer: `unikit_mobile_init`

## Calling unikit from C++ (TurboModule interop)

Other C++ TurboModules (or any native code on the JS runtime thread) can invoke
unikit directly with `jsi::Value` — no JS round-trip, no JSON marshalling. The
public entry points in `UnikitJSIBridge.hpp` share the exact path used by the
JS-side `__unikitNative.invokeTyped*`:

```cpp
#include <UnikitJSIBridge.hpp>

// JS runtime thread only (same thread-affinity contract as installUnikitJSI).
// No installUnikitJSI call required — only the FFI global package registration.
unikit_bridge::TypedInvokeResult result =
    unikit_bridge::invokeTypedById(runtime, commandId, argsValue);

switch (result.status) {
  case unikit_bridge::TypedInvokeStatus::Ok:            // result.value — decoded output
    break;
  case unikit_bridge::TypedInvokeStatus::NoStaticCodec: // fall back to invokeFrame
    break;
  case unikit_bridge::TypedInvokeStatus::CommandError:  // result.value: {code, message}
    break;                                       // (e.g. platform.unavailable)
  case unikit_bridge::TypedInvokeStatus::MalformedResponse:
    break;                                       // result.message has details
}
```

The encoder reads fields via `getProperty`, so any `jsi::Value` shaped like the
command input works — including objects produced by other C++ TurboModules.
These functions never throw; classify outcomes by `TypedInvokeStatus`.

Adjacent interop surfaces:

- **folly::dynamic input** — `UnikitTurboInterop.hpp` adds
  `invokeTypedByNameDynamic`/`invokeTypedByIdDynamic` overloads that convert a
  `folly::dynamic` to `jsi::Value` and reuse the same path (int64 beyond 2^53
  loses precision — see the header contract).
- **Binary channels** — `createChannelBytes(callback)` (JS: `createBytesChannel`)
  delivers channel payloads as `ArrayBuffer` copies — Frame frames without
  JSON serialization. Same handle/close contract as JSON channels; one handle
  works on exactly one path.
- **Synchronous invoke** — `invokeTypedSync(name, args)` (from
  `@unikit-bridge/react-native`) calls the C++ typed fast path without a Promise hop
  for UI hot paths; loud-fails with `sync.unavailable` where unavailable.

## Troubleshooting

If you see `UnikitBridge was not linked`, check in this order: `bun run
codegen`, `bun install`, `bunx --bun react-native config`; on iOS, reinstall
Pods and rebuild the native app.

Bootstrap failures are classified errors, not raw bridge text. A setup failure
(install or native engine configuration) throws `bootstrap.failed` with the
underlying error preserved as `cause`; a JSI module missing from the JS realm
(`installUnikitJSI()` not called, Expo Go, or a missed native rebuild) throws
`native.not_installed`. Branch on `error.code` and remediate by rebuilding the
native app — a JavaScript reload does not repair native drift.

An ambiguous Cargo package error is resolved by narrowing `codegen.rustManifest`
and `codegen.rustPackage` to the app crate. If the generator binary is
ambiguous, add `codegen.rustBinary`. A staticlib target error is resolved by
adding `staticlib` to `[lib] crate-type`.

## Related UniKit product: UniKit Engine

This guide covers `rustra`'s JSI bridge for React Native on iOS and Android. If
you are looking for a **non-WebView macOS / Linux desktop runtime** for
**existing bare React Native apps**, see **[UniKit Engine](https://unikit.ll3.kr/engine)**
([Engine documentation](https://unikit.ll3.kr/docs?topic=engine)). UniKit Engine
is an independent product separate from `rustra`; compatibility or combined
usage with `rustra` is not assumed or guaranteed without separate verification.
