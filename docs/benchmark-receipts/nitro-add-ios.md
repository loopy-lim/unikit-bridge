# Reproduce the iOS Simulator add comparison

[Raw results](single-call-ios.json) · [Comparison](../benchmarks.md#ios-simulator-hermes-release-single-calls-and-batches-of-32)

Use an isolated iPhone 17 simulator and a clean checkout with the measured changes. This run used an x86_64 macOS VM with 8 vCPUs, 10 GiB RAM, Xcode 26.0, the iOS 26.0.1 simulator runtime (23A8464), Rust 1.99.1, React Native 0.81.5, Hermes and Nitro 0.37.2. Set `UDID` to that simulator's identifier. Install the `x86_64-apple-ios` Rust target, Bun, Node and CocoaPods first. From the repository root:

```sh
bun install --frozen-lockfile
bun run build
cd examples/react-native-calculator
bun install --frozen-lockfile
bunx expo prebuild --platform ios --no-install
export UNIKIT_IOS_TARGET=x86_64-apple-ios UNIKIT_PROFILE=release
bun run rust:ios
(cd ios && pod install --no-repo-update)
bun run build:fingerprint
```

In the generated `ios/reactnativecalculator.xcodeproj`, set only the application target's bundle identifier to `com.unikit.nitroparity`. Do not overwrite another app. Use the add comparison, not the older multi-workload `bench:parity:ios` collector, which expects a different receipt contract.

```sh
export NODE_ENV=production EXPO_PUBLIC_UNIKIT_DEMO=nitro-parity EXPO_PUBLIC_PARITY_BATCH=1
build=ios/build/unikit-release-derived-data
xcodebuild -workspace ios/reactnativecalculator.xcworkspace -scheme reactnativecalculator \
  -configuration Release -sdk iphonesimulator -destination "platform=iOS Simulator,id=$UDID" \
  -derivedDataPath "$build" -jobs 5 ARCHS=x86_64 ONLY_ACTIVE_ARCH=YES CODE_SIGNING_ALLOWED=NO build
app=com.unikit.nitroparity
product="$build/Build/Products/Release-iphonesimulator/reactnativecalculator.app"
xcrun simctl bootstatus "$UDID" -b
xcrun simctl install "$UDID" "$product"
installed=$(xcrun simctl get_app_container "$UDID" "$app" app)
data=$(xcrun simctl get_app_container "$UDID" "$app" data)
receipt="$data/Documents/unikit-benchmark-receipt.json"
```

Launch once for a smoke check. For each measured launch, terminate the prior process, remove only its receipt, record the current Unix time in milliseconds, and run `xcrun simctl launch "$UDID" "$app"`. Record the new PID. Wait up to 40 seconds for the atomic JSON file at `$receipt`. Require a fresh start time, unique PID and run ID, `contract: unikit-nitro-add/v1`, matching generated contract and build fingerprint, iOS, Hermes, Release, `scalarBatch: true` and `nativeSnapshot: true`. Compare the installed executable, `main.jsbundle` and `Frameworks/hermes.framework/hermes` SHA-256 values against the build before and after every run. Reject missing or invalid results. The iOS file write happens after measurement and accounts for the source fingerprint change since the Android run. The recorded iOS fingerprint starts with `b3362a27`. A later Rust event test update, capability documentation and the lint directive on the sequential `await` changed the source fingerprint without changing the measured code paths. For a new run, compare against the fingerprint generated for that build.

The VM's one-minute load averages at the start and end of the first series were 92.46 and 67.28, versus 21.96 and 17.24 for the second. We collected a second 21-launch series on the same installed build. The receipt preserves both series in order with no outlier removal. The smoke check and a separate `sample` profile are excluded. The profile showed Hermes interpreter, JSI host function, Nitro conversion and Promise work, not a reliable per-layer breakdown. This is not a host-to-host speed comparison.

`src/nitro-parity/batch.ts` rotates the three lanes through all six orders, warms up for 6 rounds and times 18 rounds of 512 additions per lane and mode. All outputs and their order are checked. The native Promise resolves immediately. Take the median and range of each lane's 42 `nsPerItem.p50` values, then divide by 1,000. Percent differences use unrounded medians; wins compare p50s within each launch. A batched value is amortized time, not individual request latency.
