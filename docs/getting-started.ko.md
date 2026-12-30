[English](./getting-started.md)

# unikit 시작하기

처음이라면 [첫 Rust 명령 호출하기](learn.ko.md)부터 실습하세요. 이미 프로젝트가 있다면 [어댑터 선택](#4-어댑터-선택-가이드), [TypeScript 통합](#6-생성된-typescript를-프로젝트에-통합하기), [에러 처리](#7-에러-처리)로 바로 이동하세요.

여러 인자와 일반 반환값을 사용하는 API는 [일반 함수 등록](./function-registration.ko.md)을 참고하세요.

> **릴리스 버전:** 이 문서는 Rust crate 0.14.0과 npm 패키지 `@unikit-bridge/rustra@0.19.0`을
> 대상으로 한다. 네이티브 라이브러리·npm 패키지·생성물을 함께 갱신한다.
> [패키지 통합](migrations/package-consolidation.ko.md)과 [DX 마이그레이션 안내](migrations/0.11-to-0.12.ko.md)를 참고한다.

## 10분 요약

1. [도구를 준비](#전제-조건)한 뒤 [프로젝트를 생성](#1-설치)하고 데모가 반환한 문장을 확인하세요.
2. [계산기 예제](#2-최소-예제-calculator)에서 두 수를 받는 Rust 명령과 결과 타입을 살펴보세요.
3. [생성된 함수](#3-생성된-typescript-결과물)를 찾아 Rust의 필드 이름과 TypeScript에서 사용하는 이름을 비교하세요.
4. 대상 앱에 맞게 [Tauri](extending/tauri-setup.ko.md) 또는 [React Native](extending/react-native-setup.ko.md)를 연결하세요.

**이름 구분:** `unikit-bridge`는 Rust 크레이트, `rustra`는 CLI입니다. TypeScript에서는 `@unikit-bridge/rustra`의 하위 경로(`/node`, `/types` 등)를 사용합니다.

## 전제 조건

| 도구                         | 버전         | 필요한 경우                                                                                                |
| ---------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------- |
| Rust 툴체인                  | 1.88+ (MSRV) | 코어는 Rust 1.88 이상, 이 저장소의 선택 기능 `tauri`는 Rust 1.92 이상 필요. 저장소 개발은 Rust 1.95.0 사용 |
| Bun                          | 1.4+         | 아래 명령과 스캐폴드 데모. Bun 어댑터에는 Bun 필요                                                         |
| Node.js                      | 18+          | Node 어댑터의 대체 런타임. Bun으로도 실행 가능. 저장소 스크립트는 Node 22.6+ 필요                          |
| Cargo + 네이티브 링커        | 호스트별     | Rust 빌드에는 플랫폼 링커 필요. Node/Bun만 설정한 doctor는 별도 C++ 컴파일러나 CMake를 요구하지 않음       |
| C++ 컴파일러 / CMake         | 출력별       | C++ 출력에는 컴파일러, RN에는 둘 다 필요                                                                   |
| Xcode / CocoaPods            | iOS 전용     | React Native iOS ([RN 설정 가이드](extending/react-native-setup.ko.md) 참고)                               |
| Android SDK/NDK 27+, Java 17 | Android 전용 | React Native Android                                                                                       |

`rustra doctor`가 설정에 적용되는 행을 전부 검사한다 — [개발 허들 가이드](development-hurdles.ko.md) 참고.

---

## 1. 설치

### 가장 빠른 시작 — `rustra init --setup`

Rust와 Bun 1.4 이상이 설치되어 있으면 다음 명령을 실행한다.

```bash
bunx --bun @unikit-bridge/rustra@0.19.0 init my-project --setup
# Bun FFI를 쓰려면: bunx --bun @unikit-bridge/rustra@0.19.0 init my-bun-project --host bun --setup
```

프로젝트 생성 → 클라이언트 생성 → 의존성 설치 → Rust 빌드 → 데모 호출까지
수행한다. 설치할 때 프로젝트의 `packageManager` 또는 lockfile을 따른다.
스캐폴드는 Bun을 선택하고 `setup`, `start`, `doctor`, `codegen`, `codegen:check`,
`dev`, `demo` 스크립트를 만든다.

0.17에서는 `my-project/src/lib.rs`의 `echo`, 이 체크아웃의 0.19 템플릿에서는 `my-project/src/commands.rs`의 `add`를 수정한 뒤 다음 명령으로 첫 호출 흐름을 반복한다.

```bash
cd my-project
bun run start
```

`start`는 `rustra setup --config unikit.json --run`을 실행한다. 0.18의 Node/Bun 템플릿은 `--reuse`를 추가한다. Cargo로 증분 빌드하고 설치 입력과 생성 파일을 확인해 불필요한 설치와 생성을 건너뛴다. TS만 바꿨다면 `bun run demo`를 실행한다. `bun run setup`은
같은 준비를 수행하되 `demo`를 실행하지 않는다. 실패하면 오류를 해결하고 출력된
setup 명령으로 재시도한다. `init --force`는 스캐폴드 파일을 의도적으로 교체할 때만 사용한다.

`--setup` 없이 만들었다면 `cd my-project`, `bun install`, `bun run start` 순서로
시작한다. `unikit.json`과 `demo` 스크립트가 있는 기존 Node/Bun 프로젝트는
`rustra setup --config unikit.json --run`을 사용할 수 있다.

스캐폴드는 Cargo 크레이트, `echo` 명령, `generate` schema probe, `src/index.ts`,
`unikit.json`, `package.json`, `.gitignore`, `tsconfig.json`을 포함한다.
기본 호스트는 Node이며 `--host bun`은 네이티브 라이브러리 진입점을 추가하고
Bun FFI를 선택한다. 생성 진입점은 첫 호출 전에 Rust와 TypeScript 계약이 일치하는지 확인한다.

RN의 setup은 생성 모듈을 연결하고 `unikit:ios`·`unikit:android` 준비 스크립트를 만든다.
Tauri는 등록 헬퍼와 앱에 추가할 코드를 출력한다. 네이티브 전용 앱은 `--run` 없이
setup을 실행한 뒤 기존 플랫폼 명령으로 빌드·실행한다. 준비 완료는
Simulator·실기기·WebView 런타임 검증을 뜻하지 않는다.

기존 프로젝트에 적용할 변경점은 [0.17에서 업그레이드하기](migrations/0.17-to-0.18.ko.md)를 참고한다. 0.18에서 `rustra doctor`는 전송 방식, RN 프로필과 기본 프레임 한도를 표시한다. 신뢰하는 프로젝트에서만 `rustra doctor --probe`를 실행한다. 이 옵션은 Node 디버그 바이너리를 직접 실행해 계약 해시와 Frame·자동 배치 지원 여부를 확인한다. 실행 중인 앱이나 릴리스 바이너리의 검증은 아니다.

### 기존 앱과 일반 함수

`@unikit-bridge/rustra` 0.19.0과 `unikit-bridge`·`unikit-bridge-macros` 0.14.0을 함께 사용한다. CLI 0.19.0이 만든 프로젝트는 `^0.14.0`을 고정한다. CLI 0.18.0 이하로 만든 프로젝트는 이전 Rust 버전을 쓰므로 Tauri 호스트를 빌드하기 전에 [생성된 의존성 설정을 갱신한다](migrations/rust-0.13-to-0.14.ko.md).

```bash
rustra add --dry-run
rustra add
rustra dev
```

`package.json`이 있는 곳에서 실행한다. `add`는 Node, Bun, React Native/Expo, Tauri를 감지한다. 모호할 때만 `--host`로 선택한다. 파일과 설치 작업을 확인한 뒤 승인한다. 비대화형 승인은 `--yes`, 설치와 빌드를 `rustra setup`으로 미루려면 `--skip-setup`을 쓴다. 앱 진입점과 기존 `dev` 스크립트는 유지하고 `unikit:setup`, `unikit:dev`를 추가한다. Tauri는 출력된 등록 절차를 마치고, React Native는 네이티브 준비 후 앱을 다시 빌드한다.

0.18의 첫 호출은 `await add(20, 22)`다. 수정할 파일은 `add`에서 `unikit/src/commands.rs`, `init`에서 `src/commands.rs`다. [RN minimal](extending/react-native-setup.ko.md)은 `exports!` 안에 동기 함수를 추가하고 네이티브 앱을 다시 빌드한다. 이 프로필은 다음 `query` 예제를 지원하지 않는다.

나머지 호스트에서 `add`는 `unikit/src/lib.rs`에 아래 조회 예제도 만든다. `init`으로 시작했다면 `src/lib.rs`에 추가한다.

```rust
#[unikit::export(query)]
fn greet(name: String) -> String { format!("Hello, {name}!") }
```

템플릿에는 크레이트 루트의 `use unikit_bridge as unikit;`과 `unikit::export_scope!();`, `.build()` 앞의 `.exports()`가 들어 있다. 기존 Rust 크레이트라면 한 번만 추가한다. 동기 함수에 소유권을 넘기는 인자 0~12개를 지원한다. 기존 `.command_fn(...)`·`.function(...)`의 ID는 유지되고 Rust 문서 주석은 생성 코드에 반영된다.

```ts
import { greet } from './generated/index.js';
import { useUnikit } from '@unikit-bridge/rustra/react';

export function Greeting() {
  const { data, error } = useUnikit(greet, 'World');
  return error?.message ?? data ?? '…';
}
```

React 밖에서는 `await greet('World')`로 호출한다. Metro 등 디렉터리 경로를 지원하는 번들러는 `./generated`, Node ESM은 `./generated/index.js`에서 가져온다. 플랫폼별 기존 진입점도 그대로 쓸 수 있다. 여러 호스트를 함께 생성하면 Metro는 `index.native.ts`를 선택하고 나머지 공통 진입점은 최상위 await를 사용한다.

읽기 전용 함수에만 `export(query)`를 붙인다. `useUnikit`은 엔진별로 같은 조회를 공유하고 성공한 결과만 최대 256개, 5분간 저장한다. 마지막 구독자가 떠나면 진행 중인 조회를 취소한다. 인자가 여러 개면 튜플로 전달한다. 일반 `#[unikit::export]` 함수는 `execute()`를 호출해야 실행되며 결과를 캐시하지 않는다.

`dev`는 저장 시 다시 빌드하고 누락된 클라이언트 파일이나 오래된 계약을 복구한다. 컴파일 실패 시 마지막 정상 클라이언트를 유지하고, 다음 저장 때 빌드만 재시도한다. 이미 호출한 명령은 재실행하지 않는다. 운영 모드나 런타임 경로 직접 지정이 아니면 Node·Bun은 계약이 같은 디버그 빌드에 자동으로 다시 연결한다. 계약이 바뀌면 앱을 재시작한다. 네이티브 앱 바이너리는 플랫폼별로 다시 빌드해야 한다.

### 저장소에서 바로 체험하기

Rust·Bun·저장소용 Node.js가 설치되어 있으면 다음 명령을 실행한다.

```bash
bun run try:node
# Bun FFI를 쓰려면: bun run try:bun
```

완료하면 독립 예제 폴더를 출력한다. 그 폴더의 `src/commands.rs`를 수정한 뒤 `bun run start`로
생성·설치·빌드·호출을 반복한다. 현재 체크아웃의 패키지를 사용하고 기존 프로젝트를
보존한다. 이 검사는 registry 발행 여부를 검증하지 않는다.

### 외부 프로젝트에서 사용

```toml
[dependencies]
unikit-bridge = "0.14.0"
serde = { version = "1", features = ["derive"] }
schemars = { version = "0.8", features = ["derive"] }
```

설치 버전은 현재 Rust·npm manifest를 기준으로 한다. 어댑터는 독립 버전이며, [호환 표](compatibility-matrix.ko.md)의 버전 표를 설치 기준으로 삼는다. 이 표는 발행 또는 이 브랜치의 CI 통과를 증명하지 않는다.

TypeScript 어댑터는 사용할 환경만 설치하면 된다:

TypeScript는 통합 npm 패키지를 한 번 설치한 뒤 필요한 서브패스
(`@unikit-bridge/rustra/node`, `/bun`, `/tauri`, `/react-native` 등)를 import한다.
[패키지 통합](migrations/package-consolidation.ko.md)을 참고한다.

```bash
bun add @unikit-bridge/rustra@0.19.0
```

### 모노레포 / workspace에서 사용

unikit는 workspace 기반으로 관리하는 것이 권장된다. 최상위 `Cargo.toml`에 다음 의존성을 추가한다.

```toml
[workspace.dependencies]
unikit-bridge = { path = "crates/unikit-bridge" }
unikit-bridge-macros = { path = "crates/unikit-bridge-macros" }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
schemars = { version = "0.8", features = ["derive"] }
sha2 = "0.10"
hex = "0.4"
```

그리고 실제 패키지 크레이트(예: `examples/calculator/Cargo.toml`)에서 workspace 의존성을 가져온다.

```toml
[package]
name = "unikit-calculator-example"
edition.workspace = true
version.workspace = true
publish = false

[lib]
crate-type = ["rlib", "staticlib"]

[dependencies]
unikit-bridge.workspace = true
schemars.workspace = true
serde.workspace = true
serde_json.workspace = true
```

필요한 crate는 4개뿐이다.

| crate                  | 역할                                                           |
| ---------------------- | -------------------------------------------------------------- |
| `unikit`               | Package builder, TypeScript 생성기, JSON Schema 기반 타입 매핑 |
| `unikit-bridge-macros` | `#[command]` 속성 매크로 (unikit가 자동으로 재export)          |
| `serde` + `schemars`   | 직렬화/역직렬화 + JSON Schema 생성. 타입에 3개 derive 필요     |

---

## 2. 최소 예제: calculator

실제 동작하는 `examples/calculator`를 기준으로 단계별로 설명한다.

### 2-1. Rust 타입 정의

입력과 출력 구조체를 정의한다. 핵심은 **세 개의 derive**와 `#[serde(rename_all = "camelCase")]`다.

```rust
use unikit_bridge::prelude::*;

#[derive(Debug, Serialize, Deserialize, JsonSchema, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AddNumbersInput {
    pub a: i64,
    pub b: i64,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AddNumbersOutput {
    pub value: i64,
}
```

각 derive의 역할:

- `Serialize` / `Deserialize` — serde 기반 직렬화. JSON으로 주고받으려면 필수.
- `JsonSchema` — schemars가 JSON Schema를 자동 생성. TypeScript 타입 생성의 근거가 된다.
- `#[serde(rename_all = "camelCase")]` — Rust의 `snake_case` 필드명을 TypeScript의 `camelCase`로 자동 변환. `a`와 `b`는 변환 대상이 아니지만, `my_field` 같은 필드는 `myField`가 된다.

### 2-2. 커맨드 함수

`#[command]` 매크로를 붙여 함수를 커맨드로 등록한다.

```rust
#[command]
pub fn add_numbers(input: AddNumbersInput) -> Result<AddNumbersOutput> {
    Ok(AddNumbersOutput {
        value: input.a + input.b,
    })
}
```

규칙:

- 입력 파라미터는 **정확히 1개**. 구조체로 받는다.
- 반환값은 `Result<O>` 형태여야 한다. `unikit_bridge::prelude::Result`를 사용.
- 함수명 `add_numbers`는 자동으로 camelCase 커맨드명 `addNumbers`로 변환된다.

#### 커맨드 이름 직접 지정

`name` 속성으로 커맨드 이름을 직접 지정할 수 있다. 지정하지 않으면 함수명에서 `snake_to_lower_camel` 변환으로 자동 생성된다.

```rust
#[command(name = "customName")]
pub fn my_function(input: MyInput) -> Result<MyOutput> {
    // 커맨드명: "customName"
    Ok(MyOutput { /* ... */ })
}
```

### 2-3. Package builder

여러 커맨드를 하나의 패키지로 묶는다.

#### 개별 등록 방식

```rust
pub fn calculator_package() -> Package {
    Package::builder("examples.calculator")
        .command_fn(add_numbers)
        .build()
}
```

- `Package::builder("examples.calculator")` — 패키지 식별자. 생성된 `schema.json`에 `packageId`로 기록된다.
- `.command_fn(add_numbers)` — 함수를 커맨드로 등록. 커맨드명은 `#[command]` 매크로의 `name` 속성 또는 함수명에서 자동 추출된다.
- `.command("customName", handler)` — 이름을 직접 지정할 수도 있다.
- `.build()` — `Package` 인스턴스 생성.

#### `register!` 매크로로 일괄 등록

여러 커맨드를 한 번에 등록할 때 `register!` 매크로를 사용할 수 있다. `Package::builder()`와 함께 커맨드 함수들을 나열하면 된다.

```rust
use unikit_bridge::prelude::*;

fn main() -> Result<()> {
    let package = unikit_bridge::register!(Package::builder("my.pkg"), add_numbers, multiply)
        .build();

    // TypeScript 생성 — 스키마를 발행하고, 표면 렌더링은 CLI가
    package.generate_typescript()?.write_schema_to_dir("generated")?;
    Ok(())
}
```

`register!`는 첫 번째 인자로 `PackageBuilder`를 받고, 이후 나열된 함수들을 `.command_fn()`으로 차례대로 등록한다. 각 함수에는 `#[command]` 매크로가 적용되어 있어야 한다.

### 2-4. TypeScript 생성

한 커맨드로 전 표면을 렌더링한다: `bun run codegen` (즉 `rustra codegen --config unikit.json`).
Rust 쪽 역할은 계약 발행까지다 — `src/bin/generate.rs`가 `schema.json`만 쓰고, TS/C++ 산출물은
CLI가 이 파일에서 렌더링한다. 생성 코드의 단일 진실원이 유지된다. 이것이 calculator의 실제
프로브 bin이며 `UNIKIT_SCHEMA_OUT`를 존중한다 — 환경 변수가 있으면 그 디렉토리 안에
`schema.json`을 쓰고(이 방식으로 `codegen --check`가 작업 트리를 건드리지 않고 Rust 단계를
검증한다), 없으면 `generated/schema.json`에 기록한다.

```rust
// examples/calculator/src/bin/generate.rs
use unikit_calculator_example::calculator_package;
use std::path::PathBuf;

fn main() -> unikit_bridge::Result<()> {
    let generated = calculator_package().generate_typescript()?;
    let out = match std::env::var_os("UNIKIT_SCHEMA_OUT") {
        Some(p) if !p.is_empty() => PathBuf::from(p).join("schema.json"),
        _ => PathBuf::from("generated").join("schema.json"),
    };
    if let Some(parent) = out.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&out, generated.schema_json)?;
    println!("{} written", out.display());
    Ok(())
}
```

Rust 내에서 직접 호출도 가능하다 — `src/main.rs`의 데모 바이너리가 보여준다:

```rust
let output: AddNumbersOutput = package.invoke("addNumbers", AddNumbersInput { a: 2, b: 3 })?;
println!("2 + 3 = {}", output.value);
```

실행:

```bash
cargo run -p unikit-calculator-example          # 데모: 2 + 3 = 5
cargo run -p unikit-calculator-example --bin generate   # 계약 프로브: schema.json
bun run --cwd examples/calculator codegen                # schema.json에서 TS 표면 렌더링
```

출력:

```
2 + 3 = 5
```

그리고 `generated/` 디렉토리에 기본 파일(`types.ts`, `commands.ts`, `contract.ts`,
`frame-codecs.ts`, `frame-registry.ts`, `schema.json`)과 설정된 호스트 진입점이 생성된다.

---

## 3. 생성된 TypeScript 결과물

`generated/` 디렉토리에는 아래 기본 파일과 Frame fast path 파일인
`frame-codecs.ts`/`frame-registry.ts`(항상 생성)가 담긴다. `node`, `bun`, `tauri`,
`reactNative`를 설정하면 해당 호스트 진입점이 추가된다.

### types.ts — 타입 정의

<!-- docs:sync:begin examples/calculator/generated/types.ts -->

<!-- prettier-ignore -->
```ts
export type { EngineClient, UnikitError } from '@unikit-bridge/rustra/types';
export { UnikitCommandError } from '@unikit-bridge/rustra/types';

/**
 * 커맨드 인자로 받은 채널 핸들 — serde 표면은 plain `u32`다.
 *
 * 코드젠은 이 타입을 인식하면 TS 를 `UnikitChannel` 마커 타입으로 발행한다(런타임 값은 여전히 number — wire 는 u32 varint).
 */
export type ChannelHandle = number;

export type Item = {
  active: boolean;
  name: string;
  value: number | bigint;
};

export type OpKind = 'Clear' | {
  Set: {
  value: number | bigint;
};
};

export type ParityNode = {
  id: number;
  name: string;
  tag: string;
  note?: string | null;
  metadata: Record<string, string>;
  children: number[];
};

export type ParityTree = {
  nodes: ParityNode[];
};

/**
 * 커맨드 반환값/필드로 받은 리소스 핸들 — serde 표면은 plain `u32`.
 */
export type ResourceHandle = number;

/**
 * @deprecated Rust 내부 타입명(`Tuple_of_int32_and_int32`)이 그대로 노출된 레거시 별칭입니다.
 * 새 코드는 인라인 타입을 사용하세요 — 생성 명령 시그니처는 이미 정화됐고,
 * 이 별칭은 기존 코드 호환을 위해 유지됩니다.
 */
export type Tuple_of_int32_and_int32 = [number, number];

/**
 * @deprecated Rust 내부 타입명(`int32`)이 그대로 노출된 레거시 별칭입니다.
 * 새 코드는 인라인 타입을 사용하세요 — 생성 명령 시그니처는 이미 정화됐고,
 * 이 별칭은 기존 코드 호환을 위해 유지됩니다.
 */
export type int32 = number;

export type AddNumbersInput = {
  a: number | bigint;
  b: number | bigint;
};

export type AddNumbersOutput = {
  value: number | bigint;
};

export type BenchAddInput = {
  a: number;
  b: number;
};

export type BenchAddOutput = {
  value: number;
};

export type BenchBytesPayload = {
  data: Uint8Array | ArrayBuffer | number[];
};

export type BenchPairPayload = {
  name: string;
  value: number;
};

export type BenchStringPayload = {
  value: string;
};

export type ChannelDemoInput = {
  /** 호스트가 발급한 채널 핸들 — JS 콜백이 이 번호에 배선돼 있다. */
  channel: ChannelHandle;
  ticks: number;
};

export type ChannelDemoOutput = {
  sent: number;
  /** 만료된 핸들로의 send 시도 수(stale 무시 계약의 가시화). */
  droppedSends: number;
};

/**
 * 바이너리 채널 데모 — `channel_demo` 의 바이트 경로 쌍둥이. 모든 호스트 어댑터의 createBytesChannel/createChannelBytes 패리티를 동일 명령으로 e2e 검증한다(페이로드는 스텝 카운터 LE u64).
 */
export type ChannelDemoBytesInput = {
  /** 바이너리 채널로 발급받은 핸들. */
  channel: ChannelHandle;
  /** 전송할 프레임 수. */
  ticks: number;
};

export type ChannelDemoBytesOutput = {
  sent: number;
  droppedSends: number;
};

export type ClampInput = {
  max: number;
  min: number;
  value: number;
};

export type ClampOutput = {
  value: number;
};

export type CreateItemInput = {
  name: string;
  value: number | bigint;
};

export type CreateItemOutput = {
  item: Item;
};

/**
 * 디바이스 역량 계약 — 커맨드가 전제하는 디바이스 역량 선언의 예시.
 *
 * `device_demo` 는 `#[command(device(camera, bluetooth))]` 로 카메라·블루투스를 전제한다고 선언한다. 선언은 schema.json 의 조건부 `devices` 필드와 생성 `devices.ts`(토큰 유니언 + 커맨드별 요구 상수)의 원천이 될 뿐 런타임 게이팅은 하지 않는다 — 하드웨어 접근·권한 확인은 호스트 앱이 getDeviceStatus 로 사전 조회하는 패턴의 뼈대가 되는 예시다(여기서는 하드웨어에 접근하지 않는다).
 */
export type DeviceDemoOutput = {
  /** std::env::consts::OS — 선언과 무관한 컴파일 대상 확인용. */
  os: string;
};

export type DivideInput = {
  a: number | bigint;
  b: number | bigint;
};

export type DivideOutput = {
  value: number | bigint;
};

export type EchoGroupsInput = {
  groups: Record<string, string[]>;
};

export type EchoGroupsOutput = {
  groups: Record<string, string[]>;
};

export type EmitDemoInput = {
  /** 발행할 progress.tick 이벤트 수. */
  ticks: number | bigint;
  /** 각 스텝 사이 대기 (ms). 데모에서 이벤트 순서를 관찰하기 쉽게. */
  stepDelayMs: number | bigint;
};

export type EmitDemoOutput = {
  emitted: number | bigint;
};

export type GaugeInput = {
  limit: number | bigint;
  offset: number;
};

export type GaugeOutput = {
  next: number | bigint;
};

export type GreetInput = {
  name: string;
};

export type GreetOutput = {
  message: string;
};

/**
 * @deprecated Rust 내부 타입명(`Tuple_of_String`)이 그대로 노출된 레거시 별칭입니다.
 * 새 코드는 인라인 타입을 사용하세요 — 생성 명령 시그니처는 이미 정화됐고,
 * 이 별칭은 기존 코드 호환을 위해 유지됩니다.
 */
export type Tuple_of_String = [string];

/**
 * @deprecated Rust 내부 타입명(`String`)이 그대로 노출된 레거시 별칭입니다. 이 이름은 JS 내장 타입과 충돌하므로 특히 직접 import 하지 마세요.
 * 새 코드는 인라인 타입을 사용하세요 — 생성 명령 시그니처는 이미 정화됐고,
 * 이 별칭은 기존 코드 호환을 위해 유지됩니다.
 */
export type String = string;

export type IsEvenInput = {
  n: number | bigint;
};

export type IsEvenOutput = {
  result: boolean;
};

export type KindEchoInput = {
  kind: OpKind;
};

export type KindEchoOutput = {
  echoed: OpKind;
};

export type MultiplyInput = {
  a: number;
  b: number;
};

export type MultiplyOutput = {
  value: number;
};

export type ParityFindInput = {
  tree: ParityTree;
  id: number;
};

export type ParitySearch = {
  found: boolean;
  id: number;
  name: string;
  visited: number;
};

export type ParityQuery = {
  id: number;
};

export type ParityStored = {
  nodes: number;
};

/**
 * 플랫폼 상호운용 — 플랫폼 특화 명령의 계약 안정화 예시.
 *
 * `platformNativeInfo` 는 `#[command(platform(windows, macos))]` 로 macos/windows 에만 구현을 선언한다. 등록(id·스키마·계약 해시)은 전 플랫폼에서 동일하게 일어나고, Linux(및 기타)에서 호출하면 `platform.unavailable` 이 반환된다 (`command.not_found` 와 구분된다). 실제 구현은 cfg 로 보호해 지원 OS 에서만 주입된다 — win32/objc2 호출을 하는 실명령의 뼈대가 되는 패턴이다.
 */
export type PlatformNativeInfoOutput = {
  /** std::env::consts::OS — 컴파일 대상 OS 문자열. */
  os: string;
  /** 네이티브 윈도우 시스템 식별자 — 실제 예에서는 win32/objc2 API 조사값. */
  windowKind: string;
};

export type ProcessItemInput = {
  item: Item;
};

export type ProcessItemOutput = {
  doubled: boolean;
  item: Item;
};

/**
 * @deprecated Rust 내부 타입명(`Tuple_of_int32`)이 그대로 노출된 레거시 별칭입니다.
 * 새 코드는 인라인 타입을 사용하세요 — 생성 명령 시그니처는 이미 정화됐고,
 * 이 별칭은 기존 코드 호환을 위해 유지됩니다.
 */
export type Tuple_of_int32 = [number];

export type ResourceCloseInput = {
  handle: ResourceHandle;
};

export type ResourceCloseOutput = {
  closed: boolean;
};

export type ResourceOpenInput = {
  initial: Record<string, string>;
};

export type ResourceHandleOutput = {
  handle: ResourceHandle;
};

export type ResourceReadInput = {
  handle: ResourceHandle;
  key: string;
};

export type ResourceReadOutput = {
  found: boolean;
  value?: string | null;
};

export type ResourceWriteInput = {
  handle: ResourceHandle;
  key: string;
  value: string;
};

export type ResourceWriteOutput = {
  entries: number;
};

/**
 * @deprecated Rust 내부 타입명(`Tuple_of_double_and_double`)이 그대로 노출된 레거시 별칭입니다.
 * 새 코드는 인라인 타입을 사용하세요 — 생성 명령 시그니처는 이미 정화됐고,
 * 이 별칭은 기존 코드 호환을 위해 유지됩니다.
 */
export type Tuple_of_double_and_double = [number, number];

/**
 * @deprecated Rust 내부 타입명(`double`)이 그대로 노출된 레거시 별칭입니다.
 * 새 코드는 인라인 타입을 사용하세요 — 생성 명령 시그니처는 이미 정화됐고,
 * 이 별칭은 기존 코드 호환을 위해 유지됩니다.
 */
export type double = number;

export type ScoreTotalInput = {
  scores: Record<string, number | bigint>;
};

export type ScoreTotalOutput = {
  count: number;
  total: number | bigint;
};

export type SecureComputeInput = {
  a: number | bigint;
  b: number | bigint;
};

export type SecureComputeOutput = {
  value: number | bigint;
};

export type SizeOfInput = {
  data: Uint8Array | ArrayBuffer | number[];
};

export type SizeOfOutput = {
  checksum: number;
  len: number;
};

export type SpanInput = {
  pair: [string, number | bigint];
};

export type SpanOutput = {
  first: string;
  second: number | bigint;
};

export type SumListInput = {
  numbers: (number | bigint)[];
};

export type SumListOutput = {
  count: number;
  total: number | bigint;
};

export type TagSetInput = {
  ids: Set<number | bigint>;
};

export type TagSetOutput = {
  tags: Set<string>;
};

export type ToUpperInput = {
  s: string;
};

export type ToUpperOutput = {
  result: string;
};

export type RegistryDemoInput = {
  op: string;
};

export type RegistryDemoOutput = {
  ok: boolean;
  frozen: boolean;
  message: string;
};

/**
 * A2 와이드 정수 복합 타입 표본 — Vec<u64> + Option<i64>. 원소/옵션 레벨 uvar64/zigzag64 헬퍼가 스트림 중간 7바이트 varint 경계를 넘는 값을 무손실 왕복하는지 cross-wire 픽스처로 고정한다.
 */
export type WideAggInput = {
  samples: (number | bigint)[];
  offset?: number | bigint | null;
};

export type WideAggOutput = {
  max: number | bigint;
  adjusted: number | bigint;
};
```

<!-- docs:sync:end -->

- `EngineClient` — 모든 호스트 어댑터가 구현해야 하는 공통 인터페이스. `invoke` 하나만 있다.
- Rust의 `i64`는 TypeScript `number | bigint`로 매핑된다(2^53 초과 값 무손실 복원).
- `#[serde(rename_all = "camelCase")]` 덕분에 필드명이 자동으로 camelCase로 변환된다.
- **이 파일은 어떤 호스트별 의존성도 포함하지 않는다.** `node:`, `bun:`, `@tauri-apps`, `react-native` 같은 import가 없다.

### commands.ts — 커맨드 헬퍼 함수

```ts
import type { AddNumbersInput, AddNumbersOutput } from './types.js';
import { createGeneratedFields2 } from '@unikit-bridge/rustra/types';

// 필드 1~2개 명령은 호출당 힘(required fields)을 직접 전달하는 const 형태로 생성된다
// (1-필드 명령은 `createGeneratedFields1` 을 쓰며 (input, options) 호출 표면은 같다).
export const addNumbers = createGeneratedFields2<AddNumbersInput, AddNumbersOutput>(
  1,
  'addNumbers',
  'a',
  'b',
  'addNumbers',
);
```

- 각 `#[command]` 함수마다 TypeScript 함수가 하나씩 생성된다.
- 생성된 호스트 진입점이 `configureLazy()`를 등록하므로 호출 전에 엔진을 직접 전달하지 않는다.
- 커맨드명(`addNumbers`), 입력 타입, 출력 타입이 모두 타입 안전하게 연결된다.

### contract.ts — 계약 해시

<!-- docs:sync:begin examples/calculator/generated/contract.ts -->

<!-- prettier-ignore -->
```ts
export const GENERATED_CONTRACT_HASH = 'be8826170c3764da609a4ce6cda76a8eb105ff818dab1425d52a51b3133df747';
export const SCHEMA_VERSION = 1;
```

<!-- docs:sync:end -->

- `GENERATED_CONTRACT_HASH` — 스키마 전체를 SHA-256으로 해시한 값.
- Rust 쪽과 TypeScript 쪽이 같은 계약 버전을 공유하는지 런타임에 검증할 때 사용.
- 해시는 스키마가 바뀌면 함께 바뀌므로, docs:sync 마커가 이 샘플을 실제 생성 파일에 고정한다.

### schema.json — JSON Schema

```json
{
  "packageId": "examples.calculator",
  "schemaVersion": 1,
  "fieldOrder": "declaration",
  "commands": [
    {
      "name": "addNumbers",
      "commandId": 1,
      "inputType": "AddNumbersInput",
      "outputType": "AddNumbersOutput",
      "inputSchema": {
        "title": "AddNumbersInput",
        "type": "object",
        "required": ["a", "b"],
        "properties": {
          "a": { "type": "integer", "format": "int64" },
          "b": { "type": "integer", "format": "int64" }
        }
      },
      "outputSchema": {
        "title": "AddNumbersOutput",
        "type": "object",
        "required": ["value"],
        "properties": { "value": { "type": "integer", "format": "int64" } }
      }
    }
  ]
}
```

- schemars가 생성한 JSON Schema. 런타임 검증, 문서 자동화, 외부 도구 연동에 활용.
- 첫 커맨드만 발췌했다 — 실제 파일은 32개 커맨드 전부를 담는다.
- 네 필드는 선언됐을 때만 나타나므로 선언 없는 패키지는 바이트 동일 스키마를 유지한다: 커맨드별 `errors`(`[{ code, description, retryable }]`, `#[command(error(...))]`에서 → `errors.ts`), `devices`(`["camera", ...]`, `#[command(device(...))]`에서 → `devices.ts`), `platforms`(`.platform_command`에서), 그리고 CLI가 `devices.ts` 유니언과 `codegen.device_catalog` doctor 검사에 읽는 최상위 `deviceCapabilities` 카탈로그. 전체 셰이프는 [docs/dev/internal/codegen.ko.md](dev/internal/codegen.ko.md) 참고.

---

## 4. 어댑터 선택 가이드

생성된 TypeScript 계약은 호스트에 종속되지 않는다. 일반 앱은 플랫폼 진입점이
`EngineClient`를 lazy 설치하므로 엔진을 직접 만들거나 `configure()`하지 않는다.

### Node

이 체크아웃의 `rustra init`은 `unikit.json`에 아래 설정을 넣는다. `src/index.ts`에서 생성된 함수를 가져오면 첫 호출이 자동으로 Rust에 연결된다. 이후 호출은 같은 프로세스와 상태를 사용한다.

```json
{ "schema": "./generated/schema.json", "output": "./src/generated", "node": { "persistent": true } }
```

```ts
import { echo } from './generated/node.js';

console.log(await echo({ message: 'hello' }));
const replies = await Promise.all([echo({ message: 'one' }), echo({ message: 'two' })]);
console.log(replies);
```

스크립트가 끝날 때 연결을 직접 닫을 필요는 없다. 이벤트를 구독했다면 수신을 마칠 때 구독 해제 함수를 호출한다. 서버에서 Rust 프로세스를 즉시 종료하려면 생성된 모듈에서 `unikit`도 가져와 `unikit.dispose()`를 호출한다.

새 Node 프로젝트에서는 위처럼 `await` 전에 연달아 호출한 작은 요청을 자동으로 묶어 Rust에 한 번에 보낸다. 명령이 달라도 호출 순서를 지키며, 한 호출이 실패해도 나머지는 실행된다. 각 결과를 확인하려면 `Promise.allSettled()`를 쓴다. 순서대로 `await`한 호출, 취소 신호나 타임아웃이 있는 호출은 개별 전송한다. 기존 `serve` 호스트가 자동 배치를 지원하지 않으면 기존 방식으로 동작한다.

**같은 명령을 명시적으로 묶으려면** `await echo.batch([{ message: 'one' }, { message: 'two' }])`를 쓴다. 이 체크아웃의 CLI와 런타임을 함께 업데이트하고 코드를 다시 생성하면 `addNumbers.batch([{ a: 1, b: 2 }, { a: 3, b: 4 }])`처럼 같은 명령을 여러 입력에 적용할 수 있다. 위치 인자를 받는 함수는 `add.batch([[1, 2], [3, 4]])`처럼 튜플을 넘긴다. 결과는 입력 순서대로 반환된다. 서로 다른 명령이나 항목별 옵션이 필요하면 생성된 모듈에서 `unikit`을 가져와 `const engine = await unikit.ready()` 후 `engine.invokeBatch(entries)`를 사용한다.

`(await unikit.ready()).supports?.batch`가 `single-crossing`이면 위 `echo` 배치를 한 번에 전송한다. 구버전 `serve` 호스트는 항목별로 호출한다. 배치가 실패해도 다른 항목의 변경은 남을 수 있다.

기존 프로젝트는 `serve`와 `__unikit_capabilities`를 지원하는 경우에만 `node.persistent`를 `true`로 바꾸고 `bun run start`로 다시 생성한다. `invoke` 전용 바이너리라면 `"node": {}`를 유지한다. 코드젠은 Cargo metadata에서 바이너리와 target 디렉터리를 찾는다. 배포 경로가 다르면 `UNIKIT_NODE_BINARY`를 지정한다.

**호출별 프로세스가 필요한 경우 (`"node": {}`):**

이 runtime은 `{command, args}` → `{ok, result}` one-shot stdio protocol을 구현해야
한다. 여기에 `__unikit_contract` 예약 명령이 현재 계약 해시를 문자열로 반환해야
생성 Node 진입점의 fail-fast 검사가 통과한다. calculator와 `rustra init` 스캐폴드의
`run_invoke_stdio`가 참조 구현이다 — 아래가 그 스캐폴드를 일반화한 완전한 최소
`src/main.rs`다(약 30줄):

```rust
use serde_json::{json, Value};
use std::io::{Read, Write};

fn main() -> unikit_bridge::Result<()> {
    if std::env::args().nth(1).as_deref() == Some("invoke") {
        return run_invoke_stdio();
    }
    // 평범한 `cargo run` 데모 호출은 여기에
    Ok(())
}

fn run_invoke_stdio() -> unikit_bridge::Result<()> {
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input)?;
    let request: Value = serde_json::from_str(&input).map_err(unikit_bridge::UnikitError::invalid_args)?;
    let command = request.get("command").and_then(Value::as_str)
        .ok_or_else(|| unikit_bridge::UnikitError::invalid_args("missing command"))?;
    if command == "__unikit_contract" {
        // 생성 Node 진입점이 Rust와 TS가 같은 계약을 공유하는지 검증한다
        let hash = my_package().generate_typescript()?.contract_hash;
        let response = serde_json::to_vec(&json!({ "ok": true, "result": hash }))
            .map_err(unikit_bridge::UnikitError::internal)?;
        std::io::stdout().write_all(&response)?;
        return Ok(());
    }
    let args = request.get("args").cloned().unwrap_or_else(|| json!({}));
    let result = my_package().invoke_json(command, args)?;
    let response = serde_json::to_vec(&json!({ "ok": true, "result": result }))?;
    std::io::stdout().write_all(&response)?;
    Ok(())
}
```

이 예제는 호출마다 새 프로세스를 실행한다. 직접 연결을 관리하려면 `createNodeLoopTransport`를 쓴다 —
[`node-performance.ts`](../examples/calculator/apps/node-performance.ts) 참고.

**커스텀 transport (napi-rs 등):**

```ts
import { createNodeEngine } from '@unikit-bridge/rustra/node';

const engine = createNodeEngine({
  invoke(command, args) {
    // napi 애드온 직접 호출 등 자체 transport
    return nativeAddon.invoke(command, JSON.stringify(args));
  },
});
```

`createNodeEngine`, `createNodeProcessTransport`, `createNodeLoopTransport`는 custom
N-API와 다중 runtime을 위한 명시적 escape hatch다.

Node의 이벤트: 스키마가 이벤트를 선언하면 생성된 `node.ts` 엔트리가 `subscribeEvent`도
export한다(loop-stdio 런타임이 `events:"push"` 핸드셰이크를 받으면 stdout 프레임 푸시,
아니면 폴링 폴백). 모든 호스트의 구독·채널 표면은
[events-and-channels.ko.md](events-and-channels.ko.md)에 있다.

### Bun

Rust library는 `crate-type = ["rlib", "cdylib"]`과
`unikit_bridge::native_entry!(app_package)`를 선언한다. 설정에는 빈 Bun 블록만 둔다.

```json
{ "schema": "./generated/schema.json", "output": "./generated", "bun": {} }
```

```ts
import { addNumbers } from '../generated/bun.js';

const result = await addNumbers({ a: 20, b: 22 });
```

생성 진입점은 Release/Debug cdylib 후보를 실제 ABI 심볼까지 검사하고 Bun FFI의 stable
C ABI를 Frame engine에 연결한다. Rust 응답은 JS 소유 `ArrayBuffer`로 복사한 뒤
정확한 pointer/length로 해제한다. 다른 배포 레이아웃은 `UNIKIT_BUN_LIBRARY`로 지정한다.

### Tauri

Tauri의 `app.withGlobalTauri`를 켜고 설정에 `"tauri": {}`를 추가한다.

```ts
import { addNumbers, subscribeEvent } from '../generated/tauri.js';

await subscribeEvent('progress.tick', console.log);
const result = await addNumbers({ a: 20, b: 22 });
```

Tauri 어댑터는 개별 호출을 `unikit_dispatch`로 보낸다. 업데이트한 Rust 호스트에서는 동시에 들어온 작은 호출을 `unikit_dispatch_batch` 요청 하나로 보낼 수 있다. Bun FFI와 React Native JSI처럼 생성된 클라이언트가 [지원 여부를 자동으로 확인한다](compatibility-matrix.ko.md#invokebatch-시맨틱).

Rust 쪽에서는 `unikit_bridge::tauri_support::register`로 패키지를 Tauri 빌더에 한 줄로 등록한다.

```rust
// Tauri 앱 main.rs
use unikit_bridge::tauri_support;

fn main() {
    let builder = tauri_support::register(my_package(), tauri::Builder::default());
    builder.run(tauri::generate_context!()).expect("failed to run");
}
```

> **참고:** `tauri_support`를 사용하려면 `Cargo.toml`에서 `tauri` feature를 활성화해야 한다.
>
> ```toml
> unikit = { path = "...", features = ["tauri"] }
> ```

### React Native

#### Frame (권장 — postcard 바이너리 + JSI 동기 호출)

JSI 동기 호출과 postcard 바이너리 직렬화를 사용한다. Rust 측에는 앱 package와
native entry를 한 번 선언한다.

**Rust 측 설정:**

```rust
use unikit_bridge::prelude::*;

pub fn my_package() -> Package {
    register!(Package::builder("my.pkg"), add_numbers, multiply).build()
}

unikit_bridge::native_entry!(my_package);
```

`Cargo.toml`의 `[lib]`에는 `crate-type = ["rlib", "staticlib"]`를 둔다.

**단일 설정:**

```json
{
  "schema": "./generated/schema.json",
  "output": "./generated",
  "positional": true,
  "codegen": {
    "rustManifest": "./Cargo.toml",
    "rustBinary": "generate"
  },
  "reactNative": {}
}
```

`"positional": true`는 `generated/positional-facade.ts`를 추가로 발행한다 — 입력
필드가 0~3개인 정적 명령을 필드-위치 인자 헬퍼(`addNumbers(a, b)`) 형태로 만들어
RN JSI `invokeTyped` 진입을 직접 호출한다. 해당 형태 밖의 명령은 객체 인자
`commands.ts` 경로를 유지한다.

```bash
bunx --bun @unikit-bridge/rustra@0.19.0 doctor --config unikit.json
bunx --bun @unikit-bridge/rustra@0.19.0 codegen --config unikit.json
```

**TypeScript 측 사용:**

```ts
import { addNumbers } from '../generated/react-native';

const result = await addNumbers({ a: 20, b: 22 }); // JSI fast path
```

생성된 진입점이 첫 호출에서 JSI 설치, contract hash/schema version 검증,
`frameRegistry` 고속 엔진 설정을 동시 호출에도 한 번만 수행한다. 실패한 설치는 다음
호출에서 재시도하고, 앱이 명시적으로 `configure()`한 엔진은 늦게 끝난 설치가 덮어쓰지
않는다. 생성기는 Cargo package/library를 추론하고 앱 전용
`@unikit-bridge/generated-react-native` package에 Podspec, Gradle/CMake/JNI와 공유 C++
bridge를 만든다. Expo development build와 bare RN 모두 표준 autolinking을 쓰며,
앱 코드에는 install/configure 보일러플레이트가 남지 않는다. Expo Go는 지원하지 않는다.

그래도 설정이 실패하면 오류가 분류돼 발급된다: 부트스트랩 설정 실패는
`bootstrap.failed`(근본 오류는 `cause` 에 보존), JS realm 에 JSI 모듈이 없으면
`native.not_installed` 로 발급되며, 둘 다 `error.code` 로 분기할 수 있다. 자세한 복구
절차는 [RN 설정 가이드](extending/react-native-setup.ko.md) 문제 해결 섹션에 있다.

2026-08-24 Release 성능은 동일 공개 객체 연산의 Nitro 대비 3회 중앙값
add 1.0297x, string 1.0229x, bytes 0.9219x, pair 1.0656x다. 최신 러너는
Nitro/Unikit/FFI 순환 측정, paired 95% CI, 생성 helper/native 경로 진단을
포함하며 Bun 명령으로 JSON receipt를 자동 추출한다. 비교 범위와 기능 패리티 매트릭스는
[벤치마크 문서](benchmarks.md) §"Nitro Modules 비교" 참고.

**C++ 코덱 코드젠:** `reactNative`가 활성화되면
`unikit-generated-codecs.{hpp,cpp}`도 generated package 내부에 자동 배치되고
iOS와 Android build에 포함된다. Xcode/Podspec/Gradle에 파일을 수동 추가하지 않는다.
자세한 설정은 [React Native 셋업 가이드](extending/react-native-setup.md) 참고.

저장소의 React Native calculator 예시는 `bun run doctor`로 Bun 1.4, Rust schema와
TypeScript/native codec 동기화, Expo/Pod 연결, Rust iOS target, static archive 최신성,
필수 `extern "C"` 심볼, 설치된 Release receipt를 읽기 전용으로 검사한다. 실패마다
`bun run codegen`, `cd ios && pod install`, `bun run rust:ios`, Release 재빌드 중 어느
층을 복구해야 하는지 구체적으로 안내하므로 네이티브 문제를 TypeScript 문제로 오인하지
않게 한다. CI용 구조화 결과는 `bun run doctor -- --json`으로 얻을 수 있다.

#### JSON (저수준 transport 호환성)

```ts
import { createReactNativeEngine } from '@unikit-bridge/rustra/react-native';
import { configure } from '@unikit-bridge/rustra/types';
import { addNumbers } from '../generated/commands.js';
import { customNativeTransport } from './native-transport';

const engine = createReactNativeEngine(customNativeTransport);
configure(engine);

const result = await addNumbers({ a: 20, b: 22 });
```

이 경로는 custom transport를 직접 소유할 때만 사용한다. 일반 앱은 generated
`react-native.ts`의 caller-buffer fast path를 사용한다.

### 요약

| 환경         | 기본 생성 진입점                     | 자동 연결                         | 성능 (release, 2026-08-24)                           |
| ------------ | ------------------------------------ | --------------------------------- | ---------------------------------------------------- |
| Node         | `generated/node.ts`                  | Cargo binary + stdio              | one-shot 2.76 ms; loop 16.86 µs; N-API Frame 1.26 µs |
| Bun          | `generated/bun.ts`                   | Cargo cdylib + stable FFI + Frame | FFI Frame 2.27 µs                                    |
| Tauri        | `generated/tauri.ts`                 | global invoke/event               | WebView IPC 279.04 µs                                |
| React Native | `generated/react-native.ts`          | autolinked JSI + postcard codecs  | p50 2.71 µs (iOS Simulator receipt)                  |
| React Native | `createReactNativeEngine(transport)` | custom JSON transport             | transport 구현 종속                                  |

> `addNumbers({ a: 20, b: 22 })`의 end-to-end Release 실측이다 — 2026-08-24
> Apple Silicon에서 처음 확인했고 README 성능 표와 동일한 값이다. 평균은 양끝
> 5% trimmed mean이며, 레이어별 오버헤드·페이로드 확장·재현 명령은
> [벤치마크 문서](benchmarks.ko.md)에 있다.

모든 어댑터가 `EngineClient`를 반환하므로, 이후 코드는 환경에 상관없이 동일하다.

```ts
// 플랫폼 진입점 import가 bootstrap을 소유한다.
const result = await addNumbers({ a: 20, b: 22 });
```

---

## 5. 실행 및 테스트

### Rust 테스트

```bash
cargo test --workspace
```

모든 크레이트의 유닛 테스트를 실행한다.

### TypeScript 생성 확인

```bash
cargo run -p unikit-calculator-example --bin generate   # 계약 프로브: schema.json
bun run --cwd examples/calculator codegen                # TS 표면 렌더링
```

`generated/` 디렉토리에 TypeScript 파일이 생성되었는지 확인한다.

### 전체 호환성 테스트

```bash
bun run test:compat
```

이 명령어는 다음을 모두 실행한다.

| 스크립트        | 내용                                                                                 |
| --------------- | ------------------------------------------------------------------------------------ |
| `test:ts:node`  | Node로 생성된 클라이언트 타입 검증                                                   |
| `test:ts:bun`   | Bun으로 생성된 클라이언트 타입 검증                                                  |
| `test:adapters` | 4개 어댑터가 모두 동일한 커맨드를 올바르게 전달하는지 확인                           |
| `test:runtime`  | Node, Bun 런타임에서 실제 Rust 프로세스 호출, Tauri 앱 빌드 및 WebView에서 호출 검증 |

개별 실행도 가능하다.

```bash
# 어댑터만 테스트
bun run test:adapters

# Node 런타임만 테스트 (Rust 빌드 포함)
bun run test:runtime:node

# Tauri 런타임만 테스트
bun run test:runtime:tauri
```

---

## 6. 생성된 TypeScript를 프로젝트에 통합하기

코드 생성 후 TypeScript 프로젝트에서 생성된 파일을 사용하는 방법.

### 디렉토리 구성 예시

```
my-app/
├── rust-core/            # Rust 패키지 (unikit 사용)
│   ├── Cargo.toml
│   ├── src/lib.rs
│   └── generated/        ← unikit가 여기에 TS 생성
│       ├── types.ts
│       ├── commands.ts
│       ├── contract.ts
│       └── schema.json
├── src/
│   └── app.ts            # 여기서 생성된 TS를 import
├── tsconfig.json
└── package.json
```

### tsconfig.json 설정

생성된 파일이 프로젝트 외부에 있으면 `paths`로 매핑한다:

```json
{
  "compilerOptions": {
    "paths": {
      "@generated/*": ["./rust-core/generated/*"]
    }
  }
}
```

### 빌드 파이프라인

**권장 방식: 통합 codegen → TypeScript 빌드**

```json
// package.json
{
  "scripts": {
    "doctor": "rustra doctor --config unikit.json",
    "codegen": "rustra codegen --config unikit.json",
    "codegen:check": "rustra codegen --config unikit.json --check",
    "build:ts": "tsc",
    "build": "bun run codegen && bun run build:ts",
    "dev": "rustra dev --config unikit.json"
  }
}
```

`dev` 스크립트는 `rustra dev --config unikit.json`을 쓴다 — `rustra init`이 만드는
스캐폴드와 동일하며, Rust 소스 변경까지 감시해 schema 재생성 + TS 재생성을 한 번에
처리한다. 스키마 크레이트 외에 설정된 호스트 크레이트도 감시하고, reload 성공은 설정된
Node·Bun 런타임 프로듀서 재빌드가 끝난 뒤에만 보고된다 — 런타임 빌드가 실패하면 reload 를
억제해 구현 전용 편집이 옛 바이너리를 조용히 실행하는 일을 막는다. 재생성 전에 성공 입력
캐시를 무효화하므로, 빌드 실패나 패리티 거절 뒤에 이전 소스를 되돌리면 부분 갱신된 생성물도
치유된다. 타입 검사만 반복하고 싶다면 `tsc --watch`를 별도 스크립트로 추가한다.

debug 빌드에서 프로토타이핑하는 동안에는 생성 클라이언트에 아직 없는 Rust 핸들러를
`@unikit-bridge/rustra/types`의 `invokeLoose(engine, 'commandName', args?)`로 호출할 수 있다 — 동적
개발 티어와 미지 디바이스 토큰 벽, 릴리스 시점 게이트는 [dev-tier.ko.md](dev-tier.ko.md)에
있다.

`unikit.json`은 Rust generator를 명시한다:

```json
{
  "schema": "./generated/schema.json",
  "output": "./generated",
  "codegen": {
    "rustManifest": "./Cargo.toml",
    "rustBinary": "generate"
  }
}
```

선택적인 `scriptc` 섹션은 scriptc Native FFI 코드젠 스테이지를 켠다 — `uniffi` 와 같이
존재 자체가 기능 스위치다. 스테이지는 정적 링크 계약의 아티팩트 세 벌을 렌더한다:
`scriptc/ffi.json`(staticlib 아카이브를 libraries로 싣는 ffi_format 7 매니페스트),
`scriptc/scriptc-ffi.d.ts`(시그니처-only 선언), `scriptc/scriptc-ffi.ts`(import 가능한
소스 엔트리 — retained 콜백 시그니처는 `.d.ts` 매핑으로 표현할 수 없다). `output` 은 필수이고, `profile`(기본
`release`)은 staticlib 빌드 프로필을, `archive` 는 아카이브 경로 재정의를 받는다. 쓰기
모드는 아카이브가 없으면 `cargo build --release` 힌트와 함께 fail-closed 하고,
`codegen --check` 는 커밋된 아티팩트와 바이트 비교로 드리프트를 잡는다. 전체 그림은
calculator 예제의
[scriptc 섹션](../examples/calculator/README.md#scriptc-native-ffi-statically-linked)과
[호환성 매트릭스](compatibility-matrix.ko.md)의 scriptc 실험 호스트 행을 참고한다.

기존 프로젝트에서 자체 subcommand를 유지해야 할 때만 `cargo run`에서 `generate`
서브커맨드를 처리하도록 `main.rs`를 작성하면 된다:

```rust
fn main() -> unikit_bridge::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(|s| s.as_str()) == Some("generate") {
        let package = my_package();
        package.generate_typescript()?.write_schema_to_dir("generated")?;
    }
    Ok(())
}
```

### CI에서 계약 검증

생성된 파일이 Rust 코드와 동기화되어 있는지 확인하려면:

```bash
# Rust schema 생성부터 TS/C++ 생성물까지 확인
bun run codegen:check
```

매니페스트와 실제 파일의 바이트가 다르면 실패한다. `codegen --check`의 Rust schema
단계는 실행되지만 TS/C++/RN 검증 단계는 파일을 쓰지 않는다.

---

## 7. 에러 처리

### Rust 측

`UnikitError`로 에러를 반환한다. `Serialize`가 구현되어 있어 JSON으로 직렬화된다.

```rust
use unikit_bridge::prelude::*;

#[command]
fn divide(input: DivideInput) -> Result<DivideOutput> {
    if input.b == 0 {
        return Err(UnikitError::custom("math.divide_by_zero", "cannot divide by zero"));
    }
    Ok(DivideOutput { value: input.a / input.b })
}
```

에러 코드 종류:

| 에러 코드              | 발생 조건                            |
| ---------------------- | ------------------------------------ |
| `command.not_found`    | 존재하지 않는 커맨드 호출            |
| `command.invalid_args` | 입력 JSON 역직렬화 실패              |
| `internal`             | 내부 오류 (직렬화 실패, I/O 등)      |
| custom (지정한 코드)   | `UnikitError::custom(code, message)` |

### TypeScript 측

커맨드 호출이 실패하면 어댑터가 에러를 throw한다. 모든 호스트 어댑터(Node/Bun/Tauri/RN)는
`@unikit-bridge/rustra/types`의 `UnikitCommandError`로 정규화하므로 `instanceof` 분기가 하나뿐이다:

```ts
import { UnikitCommandError } from '@unikit-bridge/rustra/types';
import { divide } from '../generated/node.js';

try {
  const result = await divide({ a: 10, b: 0 });
} catch (e) {
  if (e instanceof UnikitCommandError) {
    console.log(e.code); // "math.divide_by_zero"
    console.log(e.message); // "cannot divide by zero"
  }
}
```

`UnikitCommandError`는 `err.code`, `err.retryable`을 노출하고, 타임아웃/취소는 각각
`TimeoutError`/`CancelledError` 서브클래스로도 잡을 수 있다. 원본 transport 에러는
`err.cause`에 보존된다.

#### 타입화 에러 가드 (Rust 측에서 에러 코드를 선언한 경우)

문자열 비교는 오타를 못 잡는다. Rust 커맨드가 도메인 에러 코드를 선언하면(참조:
[Rust API 가이드 — 커맨드별 에러 코드 선언](./rust-api-guide.ko.md)) `rustra codegen`이
`generated/errors.ts`에 커맨드별 가드도 함께 생성한다. 가드로 잡으면 code가 리터럴
유니언으로 좁혀져 코드 오타가 컴파일 에러로 바뀐다:

```ts
import { isDivideError, DivideErrorCode } from '../generated/errors.js';

try {
  await divide({ a: 10, b: 0 });
} catch (e) {
  if (isDivideError(e)) {
    if (e.code === DivideErrorCode.MathDivideByZero) {
      // 좁혀짐: e.code 는 'math.divide_by_zero' — 오타는 컴파일되지 않는다
    }
  }
  // 미선언 코드(예: 신규 네이티브가 새 코드를 반환)는 여기로 흐른다:
  // 폴백은 e instanceof UnikitCommandError + e.code 문자열 분기.
}
```

선언하지 않은 커맨드에는 가드가 없을 뿐 — 위의 일반 `UnikitCommandError` 패턴은
어디서나 그대로 동작한다.

---

## 8. TypeScript 타입 매핑

대부분의 Rust 타입이 TypeScript로 올바르게 변환된다:

| Rust 타입                           | TypeScript                      | 비고                                         |
| ----------------------------------- | ------------------------------- | -------------------------------------------- |
| `String`, `&str`                    | `string`                        |                                              |
| `i32`/`i64`/`u32`/`f32`/`f64`       | `number` 또는 `bigint`          | 64비트 정수는 safe 범위 밖에서 `bigint` 복원 |
| `bool`                              | `boolean`                       |                                              |
| `Option<T>`                         | `T \| null` (필드는 선택적 `?`) |                                              |
| `Vec<T>`                            | `T[]`                           |                                              |
| `BTreeSet<T>` / `HashSet<T>`        | `Set<T>`                        | `uniqueItems` — JSON 경로는 배열 직렬화      |
| `(A, B, C)`                         | `[A, B, C]`                     | 튜플                                         |
| `HashMap<String, T>`                | `Record<string, T>`             |                                              |
| `enum` (unit variants)              | `'VariantA' \| 'VariantB'`      | string enum 리터럴 union                     |
| 중첩 구조 (`Box<T>`, `Vec<T>` 내부) | 정의 이름 `$ref` 해석           | 재귀 타입(self-reference) 포함               |
| `anyOf` / `oneOf`                   | `A \| B` (union join)           |                                              |

`allOf`는 `A & B`, integer enum은 숫자 리터럴 union, `oneOf`+`const`는 판별
union으로 생성된다. postcard fast path(Frame 코덱)는 primitive,
Vec/Set/tuple, 원시값 map, string enum, 중첩 구조체, 그리고 single-entry
`allOf` newtype 핸들을 지원한다. 선언순을 스키마의
`fieldOrder: "declaration"`로 보증할 수 없는 레거시 스키마는 코드젠이 경고한다.

postcard가 다루지 않는 data enum(`oneOf`의 payload variant), 구조체 값 map,
재귀 구조와 collection/enum을 감싼 Option 조합은 schema-driven complex binary
codec으로 생성된다. 이 경로는 UTF-8 map key 정렬, 선언순 struct field, deterministic
variant key와 depth/payload/collection limits를 사용한다. 생성기와 Rust 양쪽이
지원하지 못하는 스키마만 JSON-in-binary(Tier 3)로 폴백하며, 필드는 조용히 삭제되지
않는다.

복잡 명령은 native-safe schema라면 RN C++ complex codec으로 직접 마샬링되고,
원시 요소 `Set`과 `int64`/`uint64`를 포함한 native-safe wide-int 경로도 이 범위에
포함된다. 객체/배열 요소 Set처럼 native-safe 판정 밖인 명령은 JS complex codec이
네이티브 `invokeFrame`을 통해 Rust handler로 전달한다. 두 경로는 같은 complex
wire를 사용한다.

---

## 요약: 전체 흐름

```
Rust 타입 정의 (Serialize + Deserialize + JsonSchema)
        |
        v
#[command] 함수 작성 (name 속성으로 커맨드명 직접 지정 가능)
        |
        v
Package::builder("id").command_fn(fn).build()
또는 register!(Package::builder("id"), fn1, fn2, ...).build()
        |
        v
package.generate_typescript()?.write_schema_to_dir("generated")   (schema.json 만)
        |
        v
rustra codegen --config unikit.json                                (TS CLI 가 전 표면 렌더링)
        |
        v
generated/
  types.ts       -- EngineClient + 입력/출력 타입
  commands.ts    -- 타입 안전한 커맨드 헬퍼 함수
  contract.ts    -- 계약 해시
  schema.json    -- JSON Schema (Rust 프로브가 발행)
        |
        v
import { addNumbers } from './generated/node.js'   (호스트 엔트리가 엔진을 lazy 설치)
        |
        v
await addNumbers({ a: 20, b: 22 })
```

> 생성 호스트 엔트리(`node.js` / `bun.js` / `tauri.js` / `react-native.ts`)는 import 시점에
> `configureLazy()`를 등록한다 — 일반 앱은 엔진을 직접 만들거나 `configure()`하지 않는다.
> 수동 `configure(engine)`는 §4의 탈출구다(커스텀 transport, 다중 런타임, custom N-API).
