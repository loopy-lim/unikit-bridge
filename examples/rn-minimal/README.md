# Minimal React Native bridge

[한국어](README.ko.md)

This standalone example measures the default `minimal` Rust + JSI bridge for new RN projects. It does not change the [full calculator](../react-native-calculator/README.md). It uses UniKit's generated TypeScript commands, frame codecs, installer and strict contract hash check.

## Run

```sh
# From the repository root
bun install --frozen-lockfile
bun run build
cd examples/rn-minimal
bun install --frozen-lockfile
bun run codegen
cargo test --manifest-path rust/Cargo.toml --locked --lib
```

- Android: set `ANDROID_HOME` with NDK 27.1.12297006 or specify `ANDROID_NDK_HOME`. Run `rustup target add aarch64-linux-android x86_64-linux-android`, then `bun run android`.
- iOS: install Xcode, CocoaPods and the Rust target, then run `bun run ios`. The default is the simulator for the host CPU. Set `UNIKIT_IOS_TARGET` to `x86_64-apple-ios` for Intel simulators, `aarch64-apple-ios-sim` for Apple Silicon simulators or `aarch64-apple-ios` for devices. Rebuild the Rust archive and app when changing targets.

`6 checks passed` verifies addition, multiplication, division, parity, divide-by-zero and overflow through Rust. This requires a native app, not Expo Go.

## 500,000-byte limit

```sh
sh check-size.sh android/app/build/outputs/apk/release/app-release.apk
sh check-size.sh /path/to/Release-iphonesimulator/UnikitBridge/libUnikitBridge.a
```

Android checks the uncompressed `libunikit_bridge.so` in the APK per ABI. iOS sums the CocoaPods JSI archive and `modules/bridge/ios/lib/libunikit_rn_minimal.a` built for the same target. These are different artifacts. Neither measurement includes the whole app, JS bundle, shared RN/Hermes libraries or build-time RAM. `bun run rust:android` and `bun run rust:ios` build only the Rust part.

## Scope

- Edit `rust/src/commands.rs`, rerun `bun run codegen`, and rebuild the native app. `build.rs` uses UniKit on the build host to derive the schema, command IDs and contract hash.
- Requests and responses default to 128 bytes each including headers. Oversized frames return `payload.too_large`. Error frames are always limited to 128 bytes.
- `panic = "unwind"` is required. Ordinary Rust handler panics become `internal` errors. This does not roll back state or isolate explicit aborts, double panics, stack exhaustion, allocation failures or native crashes.
- Register only short synchronous functions intended for public use. Choose `--rn-profile full` for events, channels, async workers, dynamic registration or runtime permission policies. Existing projects keep their profile.

## Features and large transfers

Edit `[features]` in `rust/Cargo.toml`. Add `text` to `default = []` for `echoText`, or `chunks` for `echoChunk` and a 65,568-byte frame limit. To test recovery and transfer integrity, set `default = ["chunks", "panic-probe"]` and rebuild with `bun run android` or `bun run ios`. The example checks addition immediately after an intentional panic and compares every byte of 1 MiB + 17 bytes over 17 round trips. Remove the example-only `panic-probe` before shipping.

`forEachChunk` passes sequential views of up to 64 KiB. After `frameBudgetMs` (default 4 ms), it waits for the next animation frame or a timer if animation frames are unavailable. Set `frameBudgetMs: 0` to yield between every slice. `signal` can cancel a pending yield, but cannot interrupt an active consumer. The budget does not limit the duration of one slice or memory held by the input. For files or video, stream in Rust and pass handles and progress to JS. [Usage](../../docs/extending/react-native-setup.md)

## JS probe

Tap **Run JS probe** after the checks pass in a release build. Each row warms up once, then measures 32 groups of 32 additions (sequential or concurrent), or one echo per group at each size with `chunks` enabled. The probe reports group latency, maximum zero-delay timer wait and total frame bytes and native calls across those groups. The timer includes scheduling delays; it is not a dropped-frame count. Repeat on the same device without a debugger.

Concurrent calls should show 32 batch crossings rather than 1,024 singles on a rebuilt minimal bridge. Older native modules without `invokeFrameBatch` keep using single calls. The generated JS and Rust contract hashes must still match.
