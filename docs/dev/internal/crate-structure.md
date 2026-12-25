English | [한국어](./crate-structure.ko.md)

# Crate and Package Structure

Internal documentation for project contributors. Summarizes the
responsibilities, public APIs, and build dependency relationships of each
crate/package.

---

## Cargo Workspace Configuration

The root `Cargo.toml` configures the workspace.

- **resolver**: `"3"`
- **edition**: `"2024"` (applied wholesale through workspace.package)
- **license**: MIT
- **version**: managed in the workspace `Cargo.toml` at release time. This document does not pin a version.

### Workspace Members

| Member path                           | Package name                | Role                                                                              |
| ------------------------------------- | --------------------------- | --------------------------------------------------------------------------------- |
| `crates/unikit-bridge`                | `unikit-bridge`             | Core library. Package builder, TypeScript codegen, command registration           |
| `crates/unikit-bridge-macros`         | `unikit-bridge-macros`      | `#[command]` proc macro. Compile-time signature verification (workspace-only dep) |
| `examples/calculator`                 | `unikit-calculator-example` | Calculator example. Built as rlib/cdylib/staticlib and used from RN/FFI           |
| `examples/crud`                       | `unikit-crud-example`       | CRUD pattern example (create/get/list/update/delete)                              |
| `examples/calculator-napi`            | `unikit-calculator-napi`    | napi-rs transport example                                                         |
| `examples/tauri-calculator/src-tauri` | (Tauri app)                 | Tauri backend. Uses unikit's `tauri` feature (macOS-only build)                   |
| `examples/benchmark`                  | `unikit-benchmark`          | Performance benchmark example                                                     |
| `examples/streaming`                  | `unikit-streaming-example`  | Event streaming example                                                           |
| `examples/auth`                       | `unikit-auth-example`       | Session/capability gate example                                                   |

`default-members` (what bare `cargo build`/`test` builds) excludes the
macOS-only `examples/tauri-calculator/src-tauri` — use `--workspace` to build all members.
Naming helpers (`snake_to_lower_camel`) live inside `unikit-bridge` and
`unikit-bridge-macros`; the former `unikit-bridge-naming` crate was removed.

### Workspace Dependencies

```toml
[workspace.dependencies]
unikit-bridge-macros = { path = "crates/unikit-bridge-macros" }
unikit-bridge = { path = "crates/unikit-bridge" }
serde = { version = "1", features = ["derive"] }
serde_json = { version = "1", features = ["preserve_order"] }
schemars = { version = "1.2.3", features = ["derive", "preserve_order"] }
sha2 = "0.10"
hex = "0.4"
postcard = { version = "1", default-features = false, features = ["alloc"] }
```

(Path dependencies also carry the workspace version; this document does not
pin versions.)

---

## Build Dependency Graph

```
unikit-bridge-macros (proc-macro)
  ├─ syn 2 (full)
  ├─ quote 1
  ├─ proc-macro2 1
  └─ naming.rs (internal copy)
        │
        ▼
unikit-bridge
  ├─ unikit-bridge-macros (workspace)
  ├─ schemars 1.2.3 (derive)
  ├─ serde 1 (derive)
  ├─ serde_json 1
  ├─ sha2 0.10
  ├─ hex 0.4
  ├─ postcard 1 (alloc)
  └─ tauri 2 (optional, feature = "tauri")
        │
        ▼
unikit-calculator-example
  ├─ unikit (workspace)
  ├─ schemars (workspace)
  ├─ serde (workspace)
  └─ serde_json (workspace)
        │
        ▼
tauri-calculator (src-tauri)
  └─ unikit (workspace, features = ["tauri"])
```

---

## Crate Details

### unikit-bridge (`crates/unikit-bridge`)

The core library. The entry point where users assemble a Package and generate
TypeScript clients.

**Public API:**

| Item                                      | Kind                   | Description                                                                                                           |
| ----------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `Package`                                 | struct                 | Runtime object holding the registered commands                                                                        |
| `Package::builder(id)`                    | method                 | Creates a `PackageBuilder`                                                                                            |
| `Package::invoke()` / `invoke_json()`     | method                 | Executes a command (typed / JSON)                                                                                     |
| `Package::generate_typescript()`          | method                 | Produces a `GeneratedPackage`                                                                                         |
| `PackageBuilder`                          | struct                 | Registers commands with the builder pattern                                                                           |
| `PackageBuilder::command()`               | method                 | Registers a command with an explicit name                                                                             |
| `PackageBuilder::command_fn()`            | method                 | Derives the command name automatically from the function name                                                         |
| `PackageBuilder::build()`                 | method                 | Creates a `Package`                                                                                                   |
| `GeneratedPackage`                        | struct                 | The generated TS client (4 files)                                                                                     |
| `GeneratedPackage::write_to_dir()`        | method                 | Writes the files to a directory — deprecated (single-arrow)                                                           |
| `GeneratedPackage::write_schema_to_dir()` | method                 | Writes schema.json only (contract probe)                                                                              |
| `UnikitError`                             | struct                 | Error type. Implements `Serialize`. `code + message` fields + `custom()` constructor + `code()` / `message()` getters |
| `command`                                 | macro (re-export)      | `unikit_bridge_macros::command`                                                                                       |
| `register`                                | macro (re-export)      | `unikit_bridge_macros::register`. Batch-registers multiple commands                                                   |
| `prelude`                                 | module                 | Batch import of frequently used items (including `command`, `register`)                                               |
| `tauri_support`                           | module (feature-gated) | `UnikitState`, `unikit_dispatch`, `register()` — Tauri integration helpers                                            |
| `__private`                               | module (sealed)        | `CommandInput`, `CommandOutput` traits. For proc macros only                                                          |

**Features:**

- `tauri` — enables the `tauri_support` module. Adds the `tauri` crate as a dependency.

**Key private functions (internal behavior):**

| Function                           | Description                                                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------- |
| `schema_value::<T>()`              | Builds JSON Schema + definitions with `schema_for!(T)`. Returns a `(Value, Value)` tuple |
| `short_type_name::<T>()`           | Extracts the last segment from `std::any::type_name`                                     |
| `command_name_from_handler::<F>()` | Function type name → camelCase command name                                              |
| `contract_hash()`                  | Schema JSON → SHA256 hex                                                                 |
| `ts_type_from_schema()`            | JSON Schema → TS type string. Takes 2 arguments, `(schema, definitions)`                 |
| `ts_object_from_schema()`          | JSON Schema object → TS object literal                                                   |
| `command_function_name()`          | Command name → TS function name (camelCase)                                              |
| `snake_to_lower_camel()`           | snake_case → lowerCamelCase                                                              |

---

### unikit-bridge-macros (`crates/unikit-bridge-macros`)

The proc-macro crate providing the `#[command]` attribute macro and the
`register!` macro.

**Public API:**

| Item         | Kind            | Description                                                             |
| ------------ | --------------- | ----------------------------------------------------------------------- |
| `#[command]` | attribute macro | Signature verification + trait bound assert + meta constant generation  |
| `register!`  | macro           | Batch-registers multiple commands. Form: `register!(builder, fn1, fn2)` |

**`#[command]` verification rules:**

1. The function must have exactly 1 input parameter
2. The return type must have the form `Result<O>`
3. On compile success, statically asserts the `CommandInput`, `CommandOutput` trait bounds
4. Generates the command name automatically by converting the function name snake_case → lowerCamelCase

**`#[command]` attribute:** supports `#[command(name = "customName")]` to
specify the command name explicitly. When omitted, it is generated from the
function name.

**`#[command]` generated output:**

- The original function (passed through unchanged)
- `const __UNikit_meta_{fn_name}: &str` — a constant storing the command name, referenced by the `register!` macro
- `_assert_command_bounds::<I, O>()` — compile-time trait bound verification function

**`register!` behavior:**

```rust
unikit_bridge::register!(Package::builder("pkg"), add_numbers, multiply)
```

The above expands into a `.command(name, fn)` chain by reading each
function's `__UNikit_meta_*` constant.

---

## TypeScript Package Structure

A single publishable npm package at `packages/rustra/` (`@unikit-bridge/rustra`).
Subpath exports map to modules under `packages/rustra/src/`. React Native also
ships iOS/Android/C++ native sources under `packages/rustra/native/`.

| Subpath export                       | Source module               | Factory function                       | Transport layer         |
| ------------------------------------ | --------------------------- | -------------------------------------- | ----------------------- |
| `@unikit-bridge/rustra/node`         | `src/node/index.ts`         | `createNodeEngine(transport)`          | `NodeInvokeTransport`   |
| `@unikit-bridge/rustra/bun`          | `src/bun/index.ts`          | `createBunEngine(transport)`           | `BunInvokeTransport`    |
| `@unikit-bridge/rustra/tauri`        | `src/tauri/index.ts`        | `createTauriEngine({ invoke })`        | `TauriInvoke`           |
| `@unikit-bridge/rustra/react-native` | `src/react-native/index.ts` | generated bootstrap / low-level engine | JSI + caller-buffer FFI |
| `@unikit-bridge/rustra/types`        | `src/types/index.ts`        | shared engine contract                 | host-neutral            |
| `@unikit-bridge/rustra/cli`          | `src/cli/index.ts`          | `unikit` CLI (bin)                     | —                       |

Every client implements the `EngineClient` interface
(`invoke<T>(command, args?)`). Only the Tauri adapter wraps commands in
`unikit_dispatch` internally; the rest call the transport's `invoke` directly.

The Tauri adapter additionally exports the `UnikitError` type and the
`UnikitCommandError` class. `createTauriEngine` converts `unikit_dispatch`
error responses into `UnikitCommandError` and throws it.

---

## Examples Structure

### calculator (`examples/calculator/`)

The core example. Contains a Rust crate + TypeScript tests + generated clients

- several host apps.

```
examples/calculator/
├── Cargo.toml          # unikit-calculator-example (rlib + cdylib + staticlib)
├── src/lib.rs          # add_numbers command + calculator_package() + FFI export
├── ts/
│   ├── adapter-compat.test.ts    # 4 adapter behaviors + no host-specific imports
│   ├── generated-client.test.ts  # command helper behavior + banned import check
│   └── runtime-contract.test.ts  # host apps use generated zero-config entries + RN FFI
├── generated/          # codegen output (schema.json, types.ts, commands.ts, contract.ts, frame-codecs.ts, frame-registry.ts, errors.ts, devices.ts, host entries, .unikit-generated.json)
├── apps/
│   ├── node-app.ts     # Node.js runtime app
│   └── bun-app.ts      # Bun runtime app
```

### tauri-calculator (`examples/tauri-calculator/`)

A Tauri desktop app example.

```
examples/tauri-calculator/
├── src/app.ts                # frontend, uses createTauriEngine
├── src-tauri/
│   ├── Cargo.toml            # depends on unikit (features = ["tauri"])
│   └── src/main.rs           # integrates with Tauri via unikit_support::register
```

### react-native-calculator (`examples/react-native-calculator/`)

A React Native mobile app example.

```
examples/react-native-calculator/
├── App.tsx                           # uses createReactNativeEngine
├── metro.config.js                   # shares generated/ via watchFolders
├── modules/unikit-calculator/
│   └── ios/UnikitCalculatorModule.swift  # Expo Module, calls Rust via FFI
```
