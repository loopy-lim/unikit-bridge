English | [한국어](./getting-started.ko.md)

# Getting Started with unikit

New to unikit? [Call your first Rust command](learn.md). Already have a project? Jump to [choosing an adapter](#4-adapter-selection-guide), [integrating TypeScript](#6-integrating-the-generated-typescript-into-a-project), or [handling errors](#7-error-handling).

For ordinary functions with multiple arguments and plain returns, see [function registration](./function-registration.md).

> **Release versions:** this guide targets Rust crates **0.14.0** and npm package
> **`@unikit-bridge/rustra@0.19.0`** (subpath exports for adapters). Upgrade native
> libraries, the npm package, and generated output together; see
> [package consolidation](migrations/package-consolidation.md) and
> [0.11→0.12](migrations/0.11-to-0.12.md).

**Names to know:** `unikit-bridge` is the Rust crate. `rustra` is the CLI. TypeScript imports use subpaths of `@unikit-bridge/rustra`, such as `/node` and `/types`.

## 10-Minute Summary

1. Install Rust and Bun, then scaffold and run a project:
   `bunx --bun @unikit-bridge/rustra@0.19.0 init my-project --setup`.
2. Add Rust commands in `src/lib.rs`; expose them through the package builder.
3. Run `bun run start` to generate the TypeScript client, build Rust, and call the demo.
4. For platform integration, continue with [Tauri](extending/tauri-setup.md) or [React Native](extending/react-native-setup.md).
5. For existing projects and troubleshooting, see the [development hurdles guide](development-hurdles.md).

This is the fast path; the detailed sections below remain the complete reference.

## Prerequisites

| Tool                         | Version      | When needed                                                                                                              |
| ---------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Rust toolchain               | 1.88+ (MSRV) | Core: Rust 1.88+. This checkout's optional `tauri` feature requires Rust 1.92+. Repository development uses Rust 1.95.0. |
| Bun                          | 1.4+         | The commands and scaffold demo below; the Bun adapter requires Bun                                                       |
| Node.js                      | 18+          | An alternative runtime for the Node adapter; Bun can also run it. Repository scripts require Node 22.6+                  |
| Cargo + native linker        | Per host     | Rust builds need the platform linker; Node/Bun-only doctor checks do not require a separate C++ compiler or CMake        |
| C++ compiler / CMake         | Per output   | C++ output needs a compiler; RN needs both                                                                               |
| Xcode / CocoaPods            | iOS only     | React Native iOS (see the [RN setup guide](extending/react-native-setup.md))                                             |
| Android SDK/NDK 27+, Java 17 | Android only | React Native Android                                                                                                     |

`rustra doctor` checks every row that applies to your configuration — see the
[development hurdles guide](development-hurdles.md).

---

## 1. Installation

### The Fastest Start — `rustra init --setup`

With Rust and Bun 1.4+ installed, run:

```bash
bunx --bun @unikit-bridge/rustra@0.19.0 init my-project --setup
# Bun FFI instead: bunx --bun @unikit-bridge/rustra@0.19.0 init my-bun-project --host bun --setup
```

This creates the project, generates its client, installs dependencies, builds
Rust, and runs the demo. It respects the project's `packageManager` or
lockfile when installing. The scaffold selects Bun and creates `setup`, `start`,
`doctor`, `codegen`, `codegen:check`, `dev`, and `demo` scripts.

Edit `echo` in `my-project/src/lib.rs` on 0.17 or `add` in `my-project/src/commands.rs` with the 0.19 template in this checkout. Then run:

```bash
cd my-project
bun run start
```

`start` runs `rustra setup --config unikit.json --run`. The 0.18 Node/Bun templates add `--reuse` to let Cargo check its incremental build and skip installation and generation when inputs and outputs still match. Run `bun run demo` for TS-only changes. `bun run setup` performs
the same preparation without running `demo`. If setup fails, fix the reported
error and rerun the printed setup command. Retry setup directly; `init --force`
is only for deliberately replacing scaffold files.

Without `--setup`, start with `cd my-project`, `bun install`, and `bun run start`.
For an existing Node/Bun project with `unikit.json` and a `demo` script, use
`rustra setup --config unikit.json --run`.

The scaffold includes the Cargo crate, an `echo` command, a `generate` schema
probe, `src/index.ts`, `unikit.json`, `package.json`, `.gitignore`, and
`tsconfig.json`. Node is the default host; `--host bun` adds the native library
entry and selects Bun FFI. The generated entry verifies that the Rust and
TypeScript contracts match before the first invocation.

RN setup connects the generated module and adds `unikit:ios` / `unikit:android`
preparation scripts. Tauri setup generates a registration helper and prints the
remaining app connection. Use setup without `--run` for native-only apps; then
build and launch with the existing platform commands. Preparation does not prove
simulator/device or WebView runtime acceptance.

[Upgrading from 0.17](migrations/0.17-to-0.18.md) explains which template changes to port. In 0.18 `rustra doctor` reports the transport, RN profile and default frame limit. Only in trusted projects, use `rustra doctor --probe` to execute the Node debug binary and verify its contract hash, Frame support and automatic batching. This does not inspect a running app or release binary.

### Existing apps and plain functions

Use `@unikit-bridge/rustra` 0.19.0 with `unikit-bridge` and `unikit-bridge-macros` 0.14.0. CLI 0.19.0 scaffolds pin `^0.14.0`. Projects scaffolded by CLI 0.18.0 or earlier keep the previous Rust line: [update generated manifests](migrations/rust-0.13-to-0.14.md) before building a Tauri host.

```bash
rustra add --dry-run
rustra add
rustra dev
```

Run these next to `package.json`. `add` detects Node, Bun, React Native/Expo or Tauri. Use `--host` to resolve ambiguity. Review the files and installation steps before confirming. `--yes` confirms non-interactively; `--skip-setup` defers installation and builds until `rustra setup`. Existing app entry points are left alone. The new `unikit:setup` and `unikit:dev` scripts do not replace `dev`. Finish the printed native registration steps for Tauri, or prepare and rebuild the app for React Native.

In 0.18 the first call is `await add(20, 22)`. Edit `unikit/src/commands.rs` after `add` or `src/commands.rs` after `init`. With [RN minimal](extending/react-native-setup.md), put synchronous functions inside `exports!` and rebuild the native app. This profile does not support the `query` example below.

On the other hosts `add` also puts this query in `unikit/src/lib.rs`. In a new `init` project add it to `src/lib.rs`:

```rust
#[unikit::export(query)]
fn greet(name: String) -> String { format!("Hello, {name}!") }
```

The templates include `use unikit_bridge as unikit;`, `unikit::export_scope!();` at the crate root and `.exports()` before `.build()`. Add those once in an existing Rust crate. Exports take 0–12 owned arguments and run synchronously. An existing `.command_fn(...)` or `.function(...)` keeps its ID. Rust doc comments become generated documentation.

```ts
import { greet } from './generated/index.js';
import { useUnikit } from '@unikit-bridge/rustra/react';

export function Greeting() {
  const { data, error } = useUnikit(greet, 'World');
  return error?.message ?? data ?? '…';
}
```

Use `await greet('World')` outside React. Bundlers with directory resolution, including Metro, can import `./generated`; Node ESM needs `./generated/index.js`. Existing host-specific entries still work. In mixed projects Metro selects `index.native.ts`; other multi-host entries use top-level await. Only mark read-only functions `export(query)`. `useUnikit` shares identical queries per engine, caches successes (up to 256 entries, five minutes), and cancels the pending request when its last reader leaves. Pass multiple arguments as a tuple. With plain `#[unikit::export]`, call `execute()` explicitly; the hook never caches writes.

`dev` rebuilds on save, repairs missing generated client files or a stale contract, and keeps the last working client when compilation fails. The next save retries the build, not your commands. Generated Node/Bun clients reconnect on a compatible debug build, unless production mode or a runtime override is active. Restart the app after a contract change. Native app binaries still require a platform rebuild.

### Try this checkout in one command

With Rust, Bun and the repository's Node.js runtime installed, run:

```bash
bun run try:node
# For Bun FFI: bun run try:bun
```

The command prints an isolated example directory. Edit its `src/commands.rs`, then
run `bun run start` there to generate, install, rebuild and call again. It uses
this checkout's packages, preserves existing projects, and does not verify
registry publication.

### Using in an External Project

```toml
[dependencies]
unikit-bridge = "0.14.0"
serde = { version = "1", features = ["derive"] }
schemars = { version = "0.8", features = ["derive"] }
```

Installation versions follow the current Rust and npm manifests (`@unikit-bridge/rustra`). Use the manifest-derived [compatibility table](compatibility-matrix.md). This table does not certify publication or CI success for this branch.

For TypeScript, install the unified npm package once, then import the adapter
subpath you need (`@unikit-bridge/rustra/node`, `/bun`, `/tauri`,
`/react-native`, and so on). See [package consolidation](migrations/package-consolidation.md).

```bash
bun add @unikit-bridge/rustra@0.19.0
```

### Using in a Monorepo / Workspace

Workspace-based management is recommended for unikit. Add the following dependencies
to the top-level `Cargo.toml`.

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

Then pull the workspace dependencies from your actual package crate (e.g.
`examples/calculator/Cargo.toml`).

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

Only four crates are needed.

| crate                  | Role                                                                           |
| ---------------------- | ------------------------------------------------------------------------------ |
| `unikit`               | Package builder, TypeScript generator, JSON Schema-based type mapping          |
| `unikit-bridge-macros` | The `#[command]` attribute macro (re-exported automatically by unikit)         |
| `serde` + `schemars`   | Serialization/deserialization + JSON Schema generation. Three derives per type |

---

## 2. Minimal Example: calculator

Explained step by step using the working `examples/calculator`.

### 2-1. Rust Type Definitions

Define the input and output structs. The keys are the **three derives** and
`#[serde(rename_all = "camelCase")]`.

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

Role of each derive:

- `Serialize` / `Deserialize` — serde-based serialization. Required for JSON exchange.
- `JsonSchema` — schemars generates the JSON Schema automatically. It is the basis for TypeScript type generation.
- `#[serde(rename_all = "camelCase")]` — automatically converts Rust `snake_case` field names to TypeScript `camelCase`. `a` and `b` are unaffected, but a field like `my_field` becomes `myField`.

### 2-2. Command Functions

Attach the `#[command]` macro to register a function as a command.

```rust
#[command]
pub fn add_numbers(input: AddNumbersInput) -> Result<AddNumbersOutput> {
    Ok(AddNumbersOutput {
        value: input.a + input.b,
    })
}
```

Rules:

- The input parameter is **exactly one**, received as a struct.
- The return type must be `Result<O>`. Use `unikit_bridge::prelude::Result`.
- The function name `add_numbers` is automatically converted to the camelCase command name `addNumbers`.

#### Specifying a Command Name Directly

You can specify the command name directly with the `name` attribute. When omitted, it is derived automatically from the function name via `snake_to_lower_camel` conversion.

```rust
#[command(name = "customName")]
pub fn my_function(input: MyInput) -> Result<MyOutput> {
    // command name: "customName"
    Ok(MyOutput { /* ... */ })
}
```

### 2-3. Package Builder

Bundle multiple commands into a single package.

#### Registering Individually

```rust
pub fn calculator_package() -> Package {
    Package::builder("examples.calculator")
        .command_fn(add_numbers)
        .build()
}
```

- `Package::builder("examples.calculator")` — the package identifier. Recorded as `packageId` in the generated `schema.json`.
- `.command_fn(add_numbers)` — registers the function as a command. The command name comes from the `name` attribute of the `#[command]` macro or is derived from the function name.
- `.command("customName", handler)` — lets you specify the name directly.
- `.build()` — creates the `Package` instance.

#### Batch Registration with the `register!` Macro

Use the `register!` macro to register multiple commands at once. List the command functions alongside `Package::builder()`.

```rust
use unikit_bridge::prelude::*;

fn main() -> Result<()> {
    let package = unikit_bridge::register!(Package::builder("my.pkg"), add_numbers, multiply)
        .build();

    // Generate TypeScript — publish the schema; the CLI renders the surfaces
    package.generate_typescript()?.write_schema_to_dir("generated")?;
    Ok(())
}
```

`register!` takes a `PackageBuilder` as its first argument and registers the listed functions one by one with `.command_fn()`. Each function must have the `#[command]` macro applied.

### 2-4. TypeScript Generation

One command renders every surface: `bun run codegen` (i.e. `rustra codegen --config unikit.json`).
The Rust side only publishes the contract — `src/bin/generate.rs` writes `schema.json`
(and nothing else), and the CLI renders the TypeScript/C++ artifacts from it, so there is
a single source of truth for generated code. This is the calculator's own probe, and it
respects `UNIKIT_SCHEMA_OUT`: when the variable is set, `schema.json` is written inside
that directory (this is how `codegen --check` verifies the Rust stage without touching
your working tree); when unset, it lands in `generated/schema.json`.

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

Direct invocation from Rust also works — the demo binary in `src/main.rs` shows it:

```rust
let output: AddNumbersOutput = package.invoke("addNumbers", AddNumbersInput { a: 2, b: 3 })?;
println!("2 + 3 = {}", output.value);
```

Run it:

```bash
cargo run -p unikit-calculator-example          # demo: 2 + 3 = 5
cargo run -p unikit-calculator-example --bin generate   # contract probe: schema.json
bun run --cwd examples/calculator codegen                # render TS surfaces from it
```

Output:

```
2 + 3 = 5
```

The `generated/` directory then contains the base files (`types.ts`, `commands.ts`,
`contract.ts`, `frame-codecs.ts`, `frame-registry.ts`, `schema.json`) plus any configured
host entry points.

---

## 3. Generated TypeScript Output

The `generated/` directory contains the base files below plus the Frame fast path
files `frame-codecs.ts`/`frame-registry.ts` (always emitted). Configuring `node`,
`bun`, `tauri`, or `reactNative` adds the corresponding host entry point.

### types.ts — Type Definitions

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

- `EngineClient` — the common interface every host adapter implements. It has just `invoke`.
- Rust `i64` maps to TypeScript `number | bigint` (lossless restoration for values beyond 2^53).
- Thanks to `#[serde(rename_all = "camelCase")]`, field names are converted to camelCase automatically.
- **This file contains no host-specific dependencies whatsoever.** There are no imports like `node:`, `bun:`, `@tauri-apps`, or `react-native`.

### commands.ts — Command Helper Functions

```ts
import type { AddNumbersInput, AddNumbersOutput } from './types.js';
import { createGeneratedFields2 } from '@unikit-bridge/rustra/types';

// Commands with one or two fields are generated as a const form that passes the required fields directly on each call
// (one-field commands use `createGeneratedFields1`; the (input, options) call surface is unchanged).
export const addNumbers = createGeneratedFields2<AddNumbersInput, AddNumbersOutput>(
  1,
  'addNumbers',
  'a',
  'b',
  'addNumbers',
);
```

- One TypeScript function is generated per `#[command]` function.
- The generated host entry point registers `configureLazy()`, so you do not pass an engine to each call.
- The command name (`addNumbers`), input type, and output type are all wired type-safely.

### contract.ts — Contract Hash

<!-- docs:sync:begin examples/calculator/generated/contract.ts -->

<!-- prettier-ignore -->
```ts
export const GENERATED_CONTRACT_HASH = 'be8826170c3764da609a4ce6cda76a8eb105ff818dab1425d52a51b3133df747';
export const SCHEMA_VERSION = 1;
```

<!-- docs:sync:end -->

- `GENERATED_CONTRACT_HASH` — the SHA-256 hash of the entire schema.
- Used to verify at runtime that the Rust and TypeScript sides share the same contract version.
- The hash changes with any schema change, so docs:sync pins this sample to the real generated file.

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

- The JSON Schema generated by schemars. Useful for runtime validation, automated documentation, and external tool integration.
- Shown truncated to the first command; the real file carries all 32 commands.
- Four fields appear only when declared, so undeclared packages keep byte-identical schemas: per-command `errors` (`[{ code, description, retryable }]`, from `#[command(error(...))]` → `errors.ts`), `devices` (`["camera", ...]`, from `#[command(device(...))]` → `devices.ts`), `platforms` (from `.platform_command`), and the top-level `deviceCapabilities` catalog the CLI reads for the `devices.ts` union and the `codegen.device_catalog` doctor check. See [docs/dev/internal/codegen.md](dev/internal/codegen.md) for the full shape.

---

## 4. Adapter Selection Guide

The generated TypeScript contract is host-independent. Ordinary apps do not build an
engine or call `configure()` themselves — the platform entry point installs the
`EngineClient` lazily.

### Node

`rustra init` from this checkout adds the following block to `unikit.json`. Import the generated function in `src/index.ts`. The first call connects to Rust; subsequent calls reuse the same process and state.

```json
{ "schema": "./generated/schema.json", "output": "./src/generated", "node": { "persistent": true } }
```

```ts
import { echo } from './generated/node.js';

console.log(await echo({ message: 'hello' }));
const replies = await Promise.all([echo({ message: 'one' }), echo({ message: 'two' })]);
console.log(replies);
```

Scripts can exit without closing the connection. If you subscribe to events, call the returned unsubscribe function when you're done listening. To stop the Rust process immediately on a server, also import `unikit` from the generated module and call `unikit.dispose()`.

In new Node projects, small calls made together before `await` automatically travel to Rust in one request. Commands can differ. They run in order, and a failed call does not stop the others. Use `Promise.allSettled()` to inspect individual outcomes. Sequential `await` calls and calls with a signal or timeout travel separately. Older `serve` hosts keep their existing behavior.

**To batch the same command explicitly**, use `await echo.batch([{ message: 'one' }, { message: 'two' }])`. Update the CLI and runtime together and regenerate with this checkout to use `addNumbers.batch([{ a: 1, b: 2 }, { a: 3, b: 4 }])`. Positional functions take tuples: `add.batch([[1, 2], [3, 4]])`. Results follow input order. For mixed commands or per-entry options, import `unikit` from the generated module, get `const engine = await unikit.ready()` and use `engine.invokeBatch(entries)`.

If `(await unikit.ready()).supports?.batch` is `single-crossing`, the `echo` batch above travels in one request. Older `serve` hosts dispatch per entry. A failed batch does not roll back other commands.

For an existing scaffold, set `node.persistent` to `true` and regenerate with `bun run start` only if the binary supports `serve` and `__unikit_capabilities`. Keep `"node": {}` for an `invoke`-only binary. Codegen locates the binary and target directory from Cargo metadata. Set `UNIKIT_NODE_BINARY` for a different deployment path.

**One process per call (`"node": {}`):**

This runtime must implement the one-shot stdio
protocol `{command, args}` → `{ok, result}`. On top of that, the reserved `__unikit_contract`
command must return the current contract hash as a string for the generated Node entry
point's fail-fast check to pass. `run_invoke_stdio` in the calculator and the `rustra init`
scaffold is the reference implementation — here is the complete minimal `src/main.rs`
(generalized from that scaffold, ~30 lines):

```rust
use serde_json::{json, Value};
use std::io::{Read, Write};

fn main() -> unikit_bridge::Result<()> {
    if std::env::args().nth(1).as_deref() == Some("invoke") {
        return run_invoke_stdio();
    }
    // plain `cargo run` demo invocation goes here
    Ok(())
}

fn run_invoke_stdio() -> unikit_bridge::Result<()> {
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input)?;
    let request: Value = serde_json::from_str(&input).map_err(unikit_bridge::UnikitError::invalid_args)?;
    let command = request.get("command").and_then(Value::as_str)
        .ok_or_else(|| unikit_bridge::UnikitError::invalid_args("missing command"))?;
    if command == "__unikit_contract" {
        // the generated Node entry verifies Rust and TS share one contract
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

This example starts a new process per call. For manual connection management, use `createNodeLoopTransport` — see
[`node-performance.ts`](../examples/calculator/apps/node-performance.ts).

**Custom transports (napi-rs, etc.):**

```ts
import { createNodeEngine } from '@unikit-bridge/rustra/node';

const engine = createNodeEngine({
  invoke(command, args) {
    // your own transport, e.g. a direct napi addon call
    return nativeAddon.invoke(command, JSON.stringify(args));
  },
});
```

`createNodeEngine`, `createNodeProcessTransport`, and `createNodeLoopTransport` are the
explicit escape hatches for custom N-API and multiple runtimes.

Events on Node: when the schema declares events, the generated `node.ts` entry also
exports `subscribeEvent` (push over stdout frames when the loop-stdio runtime accepts the
`events:"push"` handshake, polling fallback otherwise). Every host's subscription and
channel surface is in [events-and-channels.md](events-and-channels.md).

### Bun

The Rust library declares `crate-type = ["rlib", "cdylib"]` and
`unikit_bridge::native_entry!(app_package)`. Leave an empty Bun block in the config.

```json
{ "schema": "./generated/schema.json", "output": "./generated", "bun": {} }
```

```ts
import { addNumbers } from '../generated/bun.js';

const result = await addNumbers({ a: 20, b: 22 });
```

The generated entry point inspects Release/Debug cdylib candidates down to the actual ABI
symbols and wires Bun FFI's stable C ABI into the Frame engine. The Rust response is
copied into a JS-owned `ArrayBuffer` and freed with the exact pointer/length. Specify a
different deployment layout with `UNIKIT_BUN_LIBRARY`.

### Tauri

Turn on Tauri's `app.withGlobalTauri` and add `"tauri": {}` to the config.

```ts
import { addNumbers, subscribeEvent } from '../generated/tauri.js';

await subscribeEvent('progress.tick', console.log);
const result = await addNumbers({ a: 20, b: 22 });
```

The Tauri adapter sends individual calls through `unikit_dispatch`. With an updated Rust host, small concurrent calls can share one `unikit_dispatch_batch` request. As on Bun FFI and React Native JSI, the generated client [detects support automatically](compatibility-matrix.md#invokebatch-semantics).

On the Rust side, register the package with the Tauri builder in one line via `unikit_bridge::tauri_support::register`.

```rust
// Tauri app main.rs
use unikit_bridge::tauri_support;

fn main() {
    let builder = tauri_support::register(my_package(), tauri::Builder::default());
    builder.run(tauri::generate_context!()).expect("failed to run");
}
```

> **Note:** using `tauri_support` requires enabling the `tauri` feature in `Cargo.toml`.
>
> ```toml
> unikit = { path = "...", features = ["tauri"] }
> ```

### React Native

#### Frame (recommended — postcard binary + JSI synchronous calls)

Uses JSI synchronous calls and postcard binary serialization. On the Rust side, declare
the app package and native entry once.

**Rust-side setup:**

```rust
use unikit_bridge::prelude::*;

pub fn my_package() -> Package {
    register!(Package::builder("my.pkg"), add_numbers, multiply).build()
}

unikit_bridge::native_entry!(my_package);
```

In `Cargo.toml`, `[lib]` holds `crate-type = ["rlib", "staticlib"]`.

**Single configuration:**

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

`"positional": true` additionally emits `generated/positional-facade.ts`: static
commands whose input has 0–3 fields are published as field-positional helpers
(`addNumbers(a, b)`) that call the RN JSI `invokeTyped` entry directly. Commands
outside that shape keep the object-input `commands.ts` path.

```bash
bunx --bun @unikit-bridge/rustra@0.19.0 doctor --config unikit.json
bunx --bun @unikit-bridge/rustra@0.19.0 codegen --config unikit.json
```

**TypeScript-side usage:**

```ts
import { addNumbers } from '../generated/react-native';

const result = await addNumbers({ a: 20, b: 22 }); // JSI fast path
```

On the first call, the generated entry point performs JSI installation, contract
hash/schema version verification, and `frameRegistry` fast-engine setup exactly once
even under concurrent calls. Failed installs are retried on the next call, and an engine
explicitly `configure()`d by the app is never overwritten by a late-finishing install.
The generator infers the Cargo package/library and builds the Podspec, Gradle/CMake/JNI,
and shared C++ bridge into an app-specific `@unikit-bridge/generated-react-native` package.
Both Expo development builds and bare RN use standard autolinking, leaving no
install/configure boilerplate in app code. Expo Go is not supported.

When setup still fails, failures are classified: a bootstrap configuration error throws
`bootstrap.failed` (root cause preserved as `cause`), and a JSI module missing from the
JS realm throws `native.not_installed` — both branchable via `error.code`. See the
[React Native setup guide](extending/react-native-setup.md) troubleshooting section.

2026-08-24 Release performance on the same public object operations is a 3-run median
against Nitro of add 1.0297x, string 1.0229x, bytes 0.9219x, pair 1.0656x. The latest
runner includes Nitro/Unikit/FFI rotation measurement, paired 95% CI, and diagnostics of
the generated helper/native paths, and a Bun command extracts the JSON receipt
automatically. For the comparison scope and feature parity matrix, see the
[benchmark document](benchmarks.md) §"Nitro Modules comparison".

**C++ codec codegen:** when `reactNative` is enabled, `unikit-generated-codecs.{hpp,cpp}`
is also placed inside the generated package automatically and included in the iOS and
Android builds. You never add the files to Xcode/Podspec/Gradle by hand. For details see
the [React Native setup guide](extending/react-native-setup.md).

The repository's React Native calculator example runs `bun run doctor` to inspect,
read-only, Bun 1.4, Rust schema and TypeScript/native codec synchronization, Expo/Pod
wiring, Rust iOS targets, static archive freshness, the required `extern "C"` symbols,
and the installed Release receipt. For each failure it tells you concretely which layer
to repair — `bun run codegen`, `cd ios && pod install`, `bun run rust:ios`, or a Release
rebuild — so native problems are not mistaken for TypeScript problems. Structured output
for CI is available via `bun run doctor -- --json`.

#### JSON (low-level transport compatibility)

```ts
import { createReactNativeEngine } from '@unikit-bridge/rustra/react-native';
import { configure } from '@unikit-bridge/rustra/types';
import { addNumbers } from '../generated/commands.js';
import { customNativeTransport } from './native-transport';

const engine = createReactNativeEngine(customNativeTransport);
configure(engine);

const result = await addNumbers({ a: 20, b: 22 });
```

Use this path only when you own a custom transport directly. Ordinary apps use the
caller-buffer fast path of the generated `react-native.ts`.

### Summary

| Environment  | Default generated entry point        | Auto wiring                       | Performance (release, 2026-08-24)                    |
| ------------ | ------------------------------------ | --------------------------------- | ---------------------------------------------------- |
| Node         | `generated/node.ts`                  | Cargo binary + stdio              | 2.76 ms one-shot; loop 16.86 µs; N-API Frame 1.26 µs |
| Bun          | `generated/bun.ts`                   | Cargo cdylib + stable FFI + Frame | 2.27 µs FFI Frame                                    |
| Tauri        | `generated/tauri.ts`                 | global invoke/event               | 279.04 µs WebView IPC                                |
| React Native | `generated/react-native.ts`          | autolinked JSI + postcard codecs  | p50 2.71 µs (iOS Simulator receipt)                  |
| React Native | `createReactNativeEngine(transport)` | custom JSON transport             | Depends on transport implementation                  |

> End-to-end Release measurements of `addNumbers({ a: 20, b: 22 })`, first
> confirmed 2026-08-24 on Apple Silicon and identical to the README performance
> table. Mean values are 5% trimmed; per-layer overhead, payload scaling, and the
> reproduction commands live in the [benchmark document](benchmarks.md).

Every adapter returns an `EngineClient`, so subsequent code is identical regardless of environment.

```ts
// The platform entry point import owns the bootstrap.
const result = await addNumbers({ a: 20, b: 22 });
```

---

## 5. Running and Testing

### Rust Tests

```bash
cargo test --workspace
```

Runs the unit tests of all crates.

### Verifying the TypeScript Output

```bash
cargo run -p unikit-calculator-example --bin generate   # contract probe: schema.json
bun run --cwd examples/calculator codegen                # render TS surfaces
```

Check that the TypeScript files were created in the `generated/` directory.

### Full Compatibility Test

```bash
bun run test:compat
```

This command runs all of the following:

| Script          | Content                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------ |
| `test:ts:node`  | Validates the generated client types with Node                                             |
| `test:ts:bun`   | Validates the generated client types with Bun                                              |
| `test:adapters` | Confirms all 4 adapters pass commands correctly and identically                            |
| `test:runtime`  | Calls a real Rust process on Node/Bun, builds the Tauri app, and verifies calls in WebView |

Individual runs are also possible.

```bash
# Test the adapters only
bun run test:adapters

# Test the Node runtime only (includes the Rust build)
bun run test:runtime:node

# Test the Tauri runtime only
bun run test:runtime:tauri
```

---

## 6. Integrating the Generated TypeScript into a Project

How to use the generated files in a TypeScript project after code generation.

### Example Directory Layout

```
my-app/
├── rust-core/            # Rust package (uses unikit)
│   ├── Cargo.toml
│   ├── src/lib.rs
│   └── generated/        ← unikit generates TS here
│       ├── types.ts
│       ├── commands.ts
│       ├── contract.ts
│       └── schema.json
├── src/
│   └── app.ts            # imports the generated TS here
├── tsconfig.json
└── package.json
```

### tsconfig.json Configuration

If the generated files live outside the project, map them with `paths`:

```json
{
  "compilerOptions": {
    "paths": {
      "@generated/*": ["./rust-core/generated/*"]
    }
  }
}
```

### Build Pipeline

**Recommended approach: integrated codegen → TypeScript build**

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

The `dev` script uses `rustra dev --config unikit.json` — the same scaffold `rustra init`
creates — and watches Rust source changes too, handling schema regeneration + TS
regeneration in one pass. It watches the configured host crates in addition to the schema
crate, and a reload is reported as successful only after the configured Node and Bun
runtime producers are rebuilt — when the runtime build fails, the reload is suppressed so
an implementation-only edit cannot silently keep invoking an older binary. The
successful-input cache is invalidated before regenerating, so restoring earlier source
after a failed build or parity rejection also repairs partially updated generated
artifacts. If you only want to keep re-running the type check, add `tsc --watch` as a
separate script.

While prototyping on a debug build you can call a Rust handler that is not in the
generated client yet with `invokeLoose(engine, 'commandName', args?)` from
`@unikit-bridge/rustra/types` — the dynamic development tier, its unknown-device-token wall, and the
release-time gates are described in [dev-tier.md](dev-tier.md).

`unikit.json` names the Rust generator:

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

An optional `scriptc` section turns on the scriptc Native FFI codegen stage — like
`uniffi`, its presence is the feature switch. The stage renders three artifacts of the
static-link contract: `scriptc/ffi.json` (an ffi_format 7 manifest listing the staticlib
archive as a library), `scriptc/scriptc-ffi.d.ts` (signature-only declarations) and
`scriptc/scriptc-ffi.ts` (an importable source entry — retained-callback signatures are
not expressible in the `.d.ts` mapping).
`output` is required; `profile` (default `release`) picks the staticlib build profile and
`archive` overrides the archive path. Write mode fails closed with a
`cargo build --release` hint when the archive is missing, and `codegen --check`
byte-compares the artifacts against the committed ones. See the calculator example's
[scriptc section](../examples/calculator/README.md#scriptc-native-ffi-statically-linked)
and the scriptc host row of the [compatibility matrix](compatibility-matrix.md) for the
full picture.

Only when an existing project must keep its own subcommand, write `main.rs` to handle a
`generate` subcommand under `cargo run`:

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

### Contract Verification in CI

To confirm the generated files are in sync with the Rust code:

```bash
# Verifies everything from the Rust schema to the TS/C++ artifacts
bun run codegen:check
```

It fails if the manifest and the actual files differ by a single byte. The Rust schema
stage of `codegen --check` executes, but the TS/C++/RN verification stages write no files.

---

## 7. Error Handling

### Rust Side

Return errors as `UnikitError`. `Serialize` is implemented, so it is serialized to JSON.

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

Error codes:

| Error code             | Raised when                                       |
| ---------------------- | ------------------------------------------------- |
| `command.not_found`    | Invoking a nonexistent command                    |
| `command.invalid_args` | Input JSON deserialization failure                |
| `internal`             | Internal error (serialization failure, I/O, etc.) |
| custom (your code)     | `UnikitError::custom(code, message)`              |

### TypeScript Side

When a command call fails, the adapter throws. All host adapters (Node/Bun/Tauri/RN)
normalize it to `@unikit-bridge/rustra/types`' `UnikitCommandError`, so there is exactly one
`instanceof` branch:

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

`UnikitCommandError` exposes `err.code` and `err.retryable`; timeouts/cancellations can
also be caught as the `TimeoutError`/`CancelledError` subclasses respectively. The
original transport error is preserved in `err.cause`.

#### Typed error guards (when the Rust side declares error codes)

String comparisons don't catch typos. If the Rust command declares its domain error
codes (see the [Rust API Guide — command-scoped error
declarations](./rust-api-guide.md))), `rustra codegen` also emits `generated/errors.ts`
with one guard per command. Catch with the guard and the code becomes a literal union —
a typo'd code stops compiling:

```ts
import { isDivideError, DivideErrorCode } from '../generated/errors.js';

try {
  await divide({ a: 10, b: 0 });
} catch (e) {
  if (isDivideError(e)) {
    if (e.code === DivideErrorCode.MathDivideByZero) {
      // narrowed: e.code is 'math.divide_by_zero' and typos would not compile
    }
  }
  // Undeclared codes (e.g. a newer native returning a new code) fall through:
  // fall back to `e instanceof UnikitCommandError` + `e.code` string checks.
}
```

Commands without declarations simply have no guard — the plain
`UnikitCommandError` pattern above keeps working everywhere.

---

## 8. TypeScript Type Mapping

Most Rust types convert correctly to TypeScript:

| Rust type                                     | TypeScript                         | Notes                                                      |
| --------------------------------------------- | ---------------------------------- | ---------------------------------------------------------- |
| `String`, `&str`                              | `string`                           |                                                            |
| `i32`/`i64`/`u32`/`f32`/`f64`                 | `number` or `bigint`               | 64-bit integers restore as `bigint` outside the safe range |
| `bool`                                        | `boolean`                          |                                                            |
| `Option<T>`                                   | `T \| null` (fields optional `?`)  |                                                            |
| `Vec<T>`                                      | `T[]`                              |                                                            |
| `BTreeSet<T>` / `HashSet<T>`                  | `Set<T>`                           | `uniqueItems` — the JSON path serializes as arrays         |
| `(A, B, C)`                                   | `[A, B, C]`                        | Tuples                                                     |
| `HashMap<String, T>`                          | `Record<string, T>`                |                                                            |
| `enum` (unit variants)                        | `'VariantA' \| 'VariantB'`         | String enum literal union                                  |
| Nested structures (inside `Box<T>`, `Vec<T>`) | Resolved by definition name `$ref` | Including recursive types (self-reference)                 |
| `anyOf` / `oneOf`                             | `A \| B` (union join)              |                                                            |

`allOf` generates `A & B`, integer enums generate numeric literal unions, and
`oneOf`+`const` generates discriminated unions. The postcard fast path (Frame codec)
supports primitives, Vec/Set/tuples, maps of primitive values, string enums, nested
structs, and single-entry `allOf` newtype handles. Legacy schemas that cannot guarantee
declaration order via the schema's `fieldOrder: "declaration"` produce a codegen warning.

Data enums (payload variants of `oneOf`) that postcard does not handle, maps of struct
values, recursive structures, and Option wrapping collections/enums are generated with
the schema-driven complex binary codec. This path uses UTF-8 map key ordering,
declaration-order struct fields, deterministic variant keys, and depth/payload/collection
limits. Only schemas neither the generator nor Rust can support fall back to
JSON-in-binary (Tier 3); fields are never silently dropped.

Complex commands with a native-safe schema are marshalled directly by the RN C++ complex
codec, and native-safe wide-int paths including primitive-element `Set` and
`int64`/`uint64` are also in that scope. Commands outside the native-safe determination,
such as Sets of object/array elements, are carried by the JS complex codec through the
native `invokeFrame` to the Rust handler. Both paths use the same complex wire.

---

## Summary: The Full Flow

```
Rust type definitions (Serialize + Deserialize + JsonSchema)
        |
        v
Write #[command] functions (the command name can be set directly via the name attribute)
        |
        v
Package::builder("id").command_fn(fn).build()
or register!(Package::builder("id"), fn1, fn2, ...).build()
        |
        v
package.generate_typescript()?.write_schema_to_dir("generated")   (schema.json only)
        |
        v
rustra codegen --config unikit.json                                (TS CLI renders every surface)
        |
        v
generated/
  types.ts       -- EngineClient + input/output types
  commands.ts    -- type-safe command helper functions
  contract.ts    -- contract hash
  schema.json    -- JSON Schema (published by the Rust probe)
        |
        v
import { addNumbers } from './generated/node.js'   (host entry installs the engine lazily)
        |
        v
await addNumbers({ a: 20, b: 22 })
```

> The generated host entry (`node.js` / `bun.js` / `tauri.js` / `react-native.ts`)
> registers `configureLazy()` on import — ordinary apps never build an engine or call
> `configure()` themselves. Manual `configure(engine)` is the §4 escape hatch (custom
> transports, multiple runtimes, custom N-API).
