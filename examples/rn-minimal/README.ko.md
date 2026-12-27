# React Native 최소 브릿지

새 RN 프로젝트의 기본 프로필인 `minimal`로 Rust와 JSI를 연결하는 예제입니다. [전체 계산기](../react-native-calculator/README.ko.md)의 빌드 모드를 바꾸지 않습니다. 생성된 TypeScript 명령, 프레임 코덱, 설치 절차, 엄격한 계약 해시 검사는 UniKit의 기존 경로를 사용합니다.

## 실행

```sh
# 저장소 루트
bun install --frozen-lockfile
bun run build
cd examples/rn-minimal
bun install --frozen-lockfile
bun run codegen
cargo test --manifest-path rust/Cargo.toml --locked --lib
```

- Android: `ANDROID_HOME`과 NDK 27.1.12297006(또는 `ANDROID_NDK_HOME`)을 설정하고 `rustup target add aarch64-linux-android x86_64-linux-android` 후 `bun run android`를 실행합니다.
- iOS: Xcode, CocoaPods와 해당 Rust 타깃을 설치한 후 `bun run ios`를 실행합니다. 기본값은 호스트 CPU에 맞는 시뮬레이터입니다. Intel 시뮬레이터는 `UNIKIT_IOS_TARGET=x86_64-apple-ios`, Apple Silicon 시뮬레이터는 `aarch64-apple-ios-sim`, 실기기는 `aarch64-apple-ios`를 지정합니다. 타깃을 변경할 때는 Rust 아카이브와 앱을 모두 다시 빌드합니다.

첫 실행에서 `6 checks passed`가 표시되면 덧셈, 곱셈, 나눗셈, 짝수 판정, 0으로 나누기 오류, 정수 오버플로 오류가 Rust를 거쳐 검증된 것입니다. Expo Go에서는 실행되지 않습니다.

## 500,000바이트 기준

```sh
sh check-size.sh android/app/build/outputs/apk/release/app-release.apk
sh check-size.sh /path/to/Release-iphonesimulator/UnikitBridge/libUnikitBridge.a
```

Android는 APK에 들어간 ABI별 `libunikit_bridge.so`의 압축 전 크기를 검사합니다. iOS는 같은 타깃으로 빌드한 CocoaPods JSI 아카이브와 `modules/bridge/ios/lib/libunikit_rn_minimal.a`를 합산합니다. 플랫폼별 측정 대상이 다르며 앱 전체, JS 번들, RN·Hermes 공용 라이브러리나 컴파일 중 RAM은 포함하지 않습니다. `bun run rust:android`와 `bun run rust:ios`는 Rust 부분만 빌드합니다.

## 범위와 제약

- `rust/src/commands.rs`가 함수 선언의 원본입니다. `build.rs`가 호스트에서 UniKit을 사용해 스키마, 명령 ID, 계약 해시를 구합니다. 변경 후 `bun run codegen`과 네이티브 빌드를 다시 실행하세요.
- 기본은 헤더 포함 요청·응답 각각 128바이트입니다. 초과 시 `payload.too_large`를 반환합니다. 오류 프레임은 옵션과 관계없이 128바이트입니다.
- `panic = "unwind"`가 필수입니다. 일반적인 Rust 핸들러 패닉은 `internal` 오류로 변환합니다. 상태 변경을 되돌리지는 않으며, 명시적 abort, 이중 패닉, 스택 고갈, 메모리 할당 실패나 네이티브 크래시는 격리하지 못합니다.
- 앱에 노출할 짧은 동기 함수만 등록하세요. 이벤트·채널·비동기 작업·동적 등록·런타임 권한 정책이 필요하면 새 프로젝트에서 `--rn-profile full`을 선택하세요. 기존 프로젝트의 프로필은 자동으로 바뀌지 않습니다.

## 선택 기능과 대용량 검증

`rust/Cargo.toml`의 `[features]`에서 `default = []`에 사용할 기능을 추가합니다. `text`는 `echoText`, `chunks`는 `echoChunk`와 65,568바이트 프레임을 활성화합니다. `panic-probe`는 이 예제의 테스트 전용입니다. `default = ["chunks", "panic-probe"]`로 설정한 뒤 `bun run android` 또는 `bun run ios`로 다시 빌드하세요. 패닉 직후 덧셈이 성공하고 1 MiB + 17바이트가 17번의 왕복에서 모두 일치하는지 확인합니다. 배포 전에는 `panic-probe`를 제거하세요.

`forEachChunk`는 이미 메모리에 있는 `Uint8Array`를 최대 64 KiB씩 잘라 순차 처리합니다. 다음 조각 전에 JS 이벤트 루프에 제어권을 돌려줍니다. 전체 파일의 메모리 사용량을 제한하지는 않습니다. 파일·영상은 Rust가 직접 스트리밍하고 JS에는 핸들과 진행률만 보내는 편이 좋습니다. [사용 예시](../../docs/extending/react-native-setup.ko.md)
