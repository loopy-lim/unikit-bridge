# React Native 설정 가이드

Unikit는 Expo development build와 bare React Native에 같은 generated native
package를 사용합니다. 앱의 Podfile, Gradle settings, `MainApplication`, CMake를
직접 편집하지 않습니다.

## 새 프로젝트: 기본 최소형

`rustra add --host react-native`(기존 RN 앱에 처음 추가)와 `rustra init my-app --host react-native`는 기본적으로 `minimal`을 생성합니다. 기존 UniKit 프로젝트는 `setup`이나 `codegen`만으로 전환되지 않습니다. `add`는 `unikit/`, `init`은 프로젝트 루트에 Rust 크레이트를 생성합니다. `src/commands.rs`에 공개할 함수를 정의하세요. 기본 샘플은 `add(20, 22)`입니다. 일반적인 Rust 패닉은 `internal` 오류가 되며 이후 호출할 수 있습니다.

0.18 최소형에서는 `src/commands.rs`의 `exports!` 블록 안에 `#[unikit::export]`와 일반 동기 함수를 넣습니다. `checked` 블록은 `Ok(value)` 또는 `Err((code, message))`를 반환하는 함수용입니다. 기본 `add`는 i32 범위를 벗어나면 경계값을 반환합니다. 구형 최소형의 `commands!`와 `math.overflow` 동작은 재생성만으로 바뀌지 않습니다. 새 배치 경로에는 새 Rust `bridge.rs`와 `schema.rs`도 필요합니다. 기존 앱을 덮어쓰지 말고 별도 폴더에 새 템플릿을 만들어 변경점을 옮기세요.

`Cargo.toml`의 `[features]`에서 `default = []`를 `default = ["text", "chunks"]`처럼 바꾸세요. `text`는 `echoText`, `chunks`는 `echoChunk`와 64 KiB 조각 전송을 추가합니다. `checked` 안의 함수에는 `#[cfg(feature = "기능명")]`을 붙일 수 있습니다. 변경 후 `rustra setup`으로 스키마를 갱신하고 네이티브 준비 및 앱 빌드를 다시 실행하세요. JS만 교체하지 마세요.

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

`bytes`는 메모리에 있는 `Uint8Array`, `writeAt`은 앱의 저장 함수, `signal`은 선택적인 `AbortSignal`입니다. 취소는 조각 사이와 대기 중에 적용됩니다. 0.18은 기본 `frameBudgetMs: 4`를 소진하면 다음 조각 전에 제어권을 돌려줍니다. 매 조각 사이에 양보하려면 `0`으로 설정하세요. 동기 호출 자체는 중단하지 않습니다. 전체 데이터를 한 번에 보내거나 `Promise.all`로 조각을 쌓지 마세요. [검증 예제](../../examples/rn-minimal/README.ko.md)

이벤트·채널·비동기 워커·런타임 권한 정책이 필요하면 처음 생성할 때 `--rn-profile full`을 붙이세요. 아래는 전체형을 직접 구성하는 방법입니다.

## 1. Rust crate 준비

모바일 앱이 링크할 static library를 만들고, package 초기화를 한 줄로 export합니다.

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

`native_entry!`는 플랫폼 공통 `unikit_mobile_init` ABI를 만들고 Apple에서는 library
load 시 package를 자동 등록합니다. 앱별 함수명을 C++에 복사하지 않습니다.

## 2. 앱 설정

일반적인 단일-crate 앱은 `reactNative: {}`면 충분합니다.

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

Cargo workspace에 staticlib crate가 여러 개라면 manifest를 app crate로 좁힙니다.

```json
{
  "schema": "./generated/schema.json",
  "output": "./generated",
  "reactNative": {
    "rustManifest": "../native/Cargo.toml"
  }
}
```

manifest 자체도 여러 package를 가리킬 때만 `rustPackage`를 추가합니다. library
target 이름은 Cargo metadata에서 추론하므로 보통 `rustLibrary`는 필요 없습니다.

## 3. 생성과 설치

Bun 1.4 이상으로 의존성을 추가한 뒤 setup을 실행합니다.

```bash
bun add @unikit-bridge/rustra@0.13.0
bunx --bun rustra setup --config unikit.json
```

setup은 클라이언트와 로컬 네이티브 모듈을 생성하고 의존성을 설치하며 Rust 코어를
빌드합니다. 기존 앱 스크립트를 보존하면서 `unikit:ios`·`unikit:android` 준비 스크립트를
추가합니다. 실패하면 오류를 해결한 뒤 출력된 setup 명령으로 재시도합니다.
설치 시 프로젝트의 `packageManager` 또는 lockfile을 따릅니다.

사용하는 플랫폼만 준비한 뒤 기존 React Native 또는 Expo 명령으로 앱을 실행합니다.

```bash
bun run unikit:ios      # iOS Pods 준비
# bun run unikit:android  # Android debug APK 빌드
```

이 스크립트는 앱을 설치하거나 실행하지 않습니다. 기존 커스텀 스크립트와 충돌하면
setup이 출력한 준비 명령을 사용합니다. RN만 설정한 앱은 `setup --run` 대신 setup만
실행합니다. `--run`은 Node/Bun 프로젝트의 `demo` 스크립트용입니다.
JS 패키지와 네이티브 Unikit 0.13.0을 함께 갱신하고 앱을 다시 빌드해야 합니다.
setup 성공, registry 발행, Simulator·실기기 명령 검증은 각각 별도의 확인입니다.

생성 결과는 기본적으로 다음과 같습니다.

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

생성기는 `package.json`의 `@unikit-bridge/generated-react-native` workspace dependency가 다른
경로를 가리키면 덮어쓰지 않고 실패합니다. 이 fail-closed 동작이 기존 패키지와의
우발적 충돌을 막습니다.

## 4. 앱 코드

```ts
import { addNumbers } from './generated/react-native';

const result = await addNumbers({ a: 1, b: 2 });
```

첫 호출이 native install, contract 검증, fast engine configure를 한 번만 수행합니다.
reload 후에도 새 JavaScript runtime에 다시 설치되며, 동시 첫 호출은 하나의 bootstrap을
공유합니다. JavaScript reload는 엔진을 다시 설치할 뿐 native drift는 고치지 못합니다.
native 쪽이 바뀌었다면(static archive, JSI 심볼, 생성 코덱) native app을 재빌드한 뒤
dispose 후 재마운트하고 다시 호출합니다.

## 5. bare React Native

React Native CLI가 생성 모듈의 iOS Podspec과 Android source directory를 찾는지
확인합니다.

```bash
bunx --bun react-native config
cd ios && pod install
```

그 뒤 평소처럼 앱을 새로 빌드합니다. Metro reload만으로는 static archive나 JSI
symbol 변경이 반영되지 않습니다.

저장소의 `examples/react-native-bare-calculator`는 Expo package 없이 RN 0.81에서
TypeScript와 양 플랫폼 autolinking을 검증하는 fixture입니다.

## 6. Expo

Expo Go는 임의의 JSI native module을 포함할 수 없으므로 development build가
필수입니다.

```bash
bunx --bun expo prebuild --platform ios --no-install
bunx --bun expo run:ios
```

생성 모듈은 React Native autolinking을 사용하므로 Expo module config나 Podfile
수동 선언은 필요하지 않습니다.

## 7. 검증

```bash
bun run typecheck
bunx --bun react-native config
```

저장소 예제에서는 다음 추가 게이트를 제공합니다.

```bash
cd examples/react-native-calculator
bun run codegen
bun run test
bun run test:cpp-codec
bun run verify:native:android
bun run verify:native:ios
```

CI는 클린 Expo prebuild 후 Android Release APK의 `libunikit_bridge.so`와 iOS
Release workspace link를 확인합니다. build/link 성공은 실제 기기 실행과 별개이므로
제품 릴리스 전에는 simulator/device에서 generated command 결과도 확인해야 합니다.

## 충돌 방지 계약

- JS package: `@unikit-bridge/generated-react-native`
- native module: `UnikitBridge`
- Android namespace: `dev.unikit.bridge`
- Android library: `unikit_bridge`
- stable Rust initializer: `unikit_mobile_init`

## C++ 에서 unikit 호출 (TurboModule 상호운용)

다른 C++ TurboModule(또는 JS 런타임 스레드의 네이티브 코드)이 `jsi::Value` 로
unikit 를 직접 호출할 수 있다 — JS 왕복도 JSON 마샬링도 없다.
`UnikitJSIBridge.hpp` 의 공개 진입점은 JS 측 `__unikitNative.invokeTyped*` 와
정확히 같은 경로를 공유한다:

```cpp
#include <UnikitJSIBridge.hpp>

// JS 런타임 스레드에서만 호출(installUnikitJSI 와 동일한 스레드 친화성 계약).
// installUnikitJSI 호출은 불필요 — FFI 전역 패키지 등록만 있으면 된다.
unikit_bridge::TypedInvokeResult result =
    unikit_bridge::invokeTypedById(runtime, commandId, argsValue);

switch (result.status) {
  case unikit_bridge::TypedInvokeStatus::Ok:            // result.value — 디코딩된 출력
    break;
  case unikit_bridge::TypedInvokeStatus::NoStaticCodec: // invokeFrame 로 폴백
    break;
  case unikit_bridge::TypedInvokeStatus::CommandError:  // result.value: {code, message}
    break;                                       // (예: platform.unavailable)
  case unikit_bridge::TypedInvokeStatus::MalformedResponse:
    break;                                       // result.message 에 상세
}
```

인코더는 `getProperty` 로 필드를 읽으므로 명령 입력 형태와 같은 `jsi::Value`
라면 모두 인코딩된다 — 다른 C++ TurboModule 이 만든 객체도 그대로 쓸 수 있다.
이 함수들은 예외를 던지지 않는다 — 결과는 `TypedInvokeStatus` 로 구분한다.

인접한 상호운용 표면:

- **folly::dynamic 입력** — `UnikitTurboInterop.hpp` 의
  `invokeTypedByNameDynamic`/`invokeTypedByIdDynamic` 오버로드가 dynamic 을
  `jsi::Value` 로 변환해 동일 경로를 쓴다(2^53 초과 int64 는 정밀도 손실 —
  헤더 계약 참고).
- **바이너리 채널** — `createChannelBytes(callback)`(JS: `createBytesChannel`)
  는 채널 페이로드를 ArrayBuffer 복사본으로 전달한다 — JSON 직렬화 없이
  Frame 프레임. JSON 채널과 동일한 핸들/close 계약, 한 핸들은 한 경로.
- **동기 invoke** — `invokeTypedSync(name, args)`(`@unikit-bridge/react-native`)는
  UI 핫패스에서 Promise 홉 없이 C++ typed fast path 를 직접 쓴다 — 미지원
  환경은 `sync.unavailable` 로 loud-fail.

## 문제 해결

`UnikitBridge was not linked`가 나오면 `bun run codegen`, `bun install`,
`bunx --bun react-native config` 순서로 확인하고 iOS는 Pods를 다시 설치한 뒤 native
app을 재빌드합니다.

부트스트랩 실패도 분류된 오류로 발급됩니다. 설정 실패(install 또는 native engine
구성)는 `bootstrap.failed` 로 발급되고 근본 오류가 `cause` 에 보존되며, JS realm 에
JSI 모듈이 없으면(`installUnikitJSI()` 미호출, Expo Go, 네이티브 재빌드 누락)
`native.not_installed` 로 발급됩니다. `error.code` 로 분기하고 native app 재빌드로
복구합니다 — JavaScript reload는 native drift를 복구하지 못합니다.

Cargo package가 모호하다는 오류는 `codegen.rustManifest`와
`codegen.rustPackage`를 app crate로 좁혀 해결합니다. generator binary가 모호하면
`codegen.rustBinary`를 추가합니다. staticlib target 오류는 `[lib] crate-type`에
`staticlib`를 추가합니다.

## 관련 독립 제품: UniKit Engine

이 문서는 iOS·Android React Native 앱에 Rust 코어를 연결하는 `rustra` JSI 브릿지를 다룹니다.
**기존 bare React Native 앱을 WebView 없이 실행하는 macOS·Linux용 데스크톱 런타임**을 찾고 있다면
독립 제품인 **[UniKit Engine](https://unikit.ll3.kr/engine)**([Engine 문서](https://unikit.ll3.kr/docs?topic=engine))을 참고하세요.
UniKit Engine은 `rustra`와 별개 제품이며, 별도 검증 전까지 `rustra`와의 호환성이나 결합 동작을 보장하지 않습니다.
