# Reproduce the Android add comparison

This is an emulator diagnostic, not the physical-device parity gate. [Twenty-one paired launches](single-call-android.json) used an API 35 x86_64 emulator on a shared Linux host. The [earlier unpaired measurements](nitro-add-android.json) are not used in the paired ratios. See [the comparison](../benchmarks.md#android-hermes-release-single-calls-and-batches-of-32). Inputs are prepared outside timing. Each lane includes JS scheduling, JSI, conversion, computation, result construction and validation, not installation or bootstrap. The diagnostic does not isolate the CPU cost of any one layer. The receipt retains all 42 runs without filtering. The [previous scalar ABI experiment](scalar-batch-android.json) compared `old-batch` (one Rust dispatch per item) with `scalar-final` (one per batch). The [batch route experiment](cached-batch-android.json) compared `scalar-final` with `cached-route`, which added cached command routes, native snapshots and dedicated generated batch codecs. Do not compare absolute times across experiments.

From the repository root with the Android SDK, NDK, JDK 21, `cargo-ndk`, Rust's `x86_64-linux-android` target, Bun and Node installed:

```sh
bun install --frozen-lockfile
bun run --cwd packages/rustra build
cd examples/react-native-calculator
bun install --frozen-lockfile
bun run codegen
bunx expo prebuild --platform android --no-install
```

Use a dedicated emulator and set **only** the generated `android/app/build.gradle` `applicationId` to `com.unikit.nitroparity`, leaving the namespace unchanged. Do not install over an unrelated app. The example already includes the Nitrogen-generated spec and the native C++ batch methods.

```sh
export NODE_ENV=production EXPO_PUBLIC_UNIKIT_DEMO=nitro-parity EXPO_PUBLIC_PARITY_BATCH=1
ANDROID_ABIS=x86_64-linux-android bun run rust:android
bun run build:fingerprint
cd android
./gradlew :app:assembleRelease -x lint -x test -PreactNativeArchitectures=x86_64
apk=app/build/outputs/apk/release/app-release.apk
sha256sum "$apk"
adb -s "$SERIAL" install -r "$apk"
```

Set `SERIAL` to the emulator serial before installation. Keep both release APKs. `cached-route` reuses the previous APK (SHA-256 `6e0fccbd6baf54929c8e42902ebbd5effe0c79a358568dc932c8e0ab88f784e1`). `fixed-fields` is the current build. The change is confined to argument forwarding in `global-fields.ts` and `react-native-core.ts`; the native ABI, benchmark and batch implementation are unchanged. Both report `scalarBatch: true` and `nativeSnapshot: true`. Before timing, both check the native scalar result, a generated divide-by-zero rejection and a getter that truncates the original array.

Run 21 pairs, starting with the old build and reversing the order for every other pair. Reinstall the corresponding APK before each launch. Stop only the benchmark app, launch, and wait for the receipt:

```sh
app=com.unikit.nitroparity
adb -s "$SERIAL" shell am force-stop "$app"
adb -s "$SERIAL" shell am start -W -n "$app/com.altshifted.reactnativecalculator.MainActivity"
pid=$(adb -s "$SERIAL" shell pidof "$app" | tr -d '\r')
adb -s "$SERIAL" logcat --pid "$pid" -v raw -s ReactNativeJS:I
```

Read `UNIKIT_NITRO_ADD=` from this PID, then stop logcat. Reject `UNIKIT_PARITY_FAILED`, missing results, reused PIDs/run IDs, mismatched build fingerprints, or a changed installed APK hash (`adb shell pm path` then `adb shell sha256sum` on the returned path). The receipt records ns/item. For each build, mode and lane take the median of 21 `nsPerItem[lane].p50` values and divide by 1,000. Ratios use unrounded medians. Count wins by comparing p50 values directly within each pair or, for Nitro, within each new launch. For sequential calls, the two-sided exact sign test gives p=0.00149 against the previous build (18/21), p=0.189 against Nitro native Promise (14/21) and p=0.0266 against Nitro sync + Promise (5/21). These descriptive p-values are not adjusted for multiple comparisons. This is not an equivalence test. `promiseAll` issues 32 independent calls; only `batch` uses a native batch method. The older parity harness's `batch` sampling parameter does not implement this comparison.
