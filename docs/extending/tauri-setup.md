English | [한국어](./tauri-setup.ko.md)

# Adding unikit to an Existing Tauri App

A file-by-file walkthrough for putting unikit commands into a Tauri v2 app you
already have. A complete
working app built exactly this way lives in
[`examples/tauri-calculator`](../../examples/tauri-calculator/).

## Prepare the existing app in one command

With `unikit.json` at your frontend root and `"tauri": {}` enabled, run CLI 0.19.0.
Use Rust 1.92+ and Tauri 2.13.1. CLI 0.19.0 scaffolds already set both the Rust core and Tauri host to Unikit 0.14.0. Projects scaffolded by CLI 0.18.0 or earlier still need the [upgrade steps](../migrations/rust-0.13-to-0.14.md).

```bash
bunx --bun @unikit-bridge/rustra@0.19.0 setup --config unikit.json
```

Setup generates clients, installs dependencies, builds the selected Rust core,
enables `app.withGlobalTauri`, and creates `src-tauri/src/unikit_setup.rs`. It
detects the core library and its public zero-argument `Package` factory. Existing
native Rust sources and Cargo dependencies are preserved. Add any dependency
lines printed by setup, then register your existing builder:

```rust
mod unikit_setup;
// Keep your existing plugins and managed state on builder.
let builder = unikit_setup::register(builder);
```

If the app has native Tauri commands, replace its `.invoke_handler(...)` with
`unikit_setup::with_app_commands(builder, tauri::generate_handler![greet, open_document])`
instead of `register`. Keep that as the final handler installation. Import
commands from the generated `tauri.js` entry and rebuild your Tauri app.

Repeated setup preserves identical files and refuses to overwrite an edited
adapter. Multiple package factories require an explicit selection rather than a
guess. If setup fails, fix the reported error and rerun the printed setup command.
Preparation, native app build, WebView runtime acceptance and registry publication
are separate checks.

| #   | File                           | Change                                                          |
| --- | ------------------------------ | --------------------------------------------------------------- |
| 1   | Rust core crate — `src/lib.rs` | define `#[command]` functions + a package function              |
| 2   | Frontend root — `unikit.json`  | add `"tauri": {}` and the codegen generator keys                |
| 3   | `src-tauri/Cargo.toml`         | depend on the core crate + `unikit` with the `tauri` feature    |
| 4   | `src-tauri/src/main.rs`        | register the package with `tauri_support::register_with_events` |
| 5   | `src-tauri/tauri.conf.json`    | set `app.withGlobalTauri: true`                                 |
| 6   | frontend (e.g. `src/app.ts`)   | import from `../generated/tauri.js` — no engine setup code      |

## 1. Rust core crate: commands and package

In the crate that holds your business logic (here `unikit-app`, adjust paths to
your layout):

```rust
// unikit-app/src/lib.rs
use unikit_bridge::prelude::*;

#[bridge_type]
pub struct AddNumbersInput { pub a: i64, pub b: i64 }

#[bridge_type]
pub struct AddNumbersOutput { pub value: i64 }

#[command]
pub fn add_numbers(input: AddNumbersInput) -> Result<AddNumbersOutput> {
    Ok(AddNumbersOutput { value: input.a + input.b })
}

pub fn package() -> Package {
    unikit_bridge::build!("dev.unikit.app", add_numbers).done()
}
```

## 2. `unikit.json` — turn on the Tauri host

Create (or extend) `unikit.json` at the frontend root, next to `package.json`
and `src-tauri/`. Point `codegen.rustManifest` at the Rust core crate. In this
layout the core is `unikit-app/`, and generated clients stay at frontend
`generated/`. The empty `tauri` block infers standard Tauri APIs:

```json
{
  "schema": "./generated/schema.json",
  "output": "./generated",
  "codegen": {
    "rustManifest": "./unikit-app/Cargo.toml",
    "rustBinary": "generate"
  },
  "tauri": {}
}
```

Then generate the client surfaces:

```bash
bunx --bun @unikit-bridge/rustra@0.19.0 codegen --config unikit.json
```

This renders `generated/tauri.ts` (plus `types.ts`, `commands.ts`, `contract.ts`).
If the schema probe binary does not exist yet, add a `generate` bin to the crate
that calls `package().generate_typescript()?.write_schema_to_dir("generated")` —
see [getting started §2-4](../getting-started.md).

The generated entry supplies the expected contract hash and defaults to strict
native startup verification. The current Rust registration exposes
`unikit_contract_hash`; update Rust and generated TypeScript together. Use the
matching Unikit and CLI release versions above. Old/custom
native hosts need an explicit `contractVerification: 'warn'` or `'off'` if
verification cannot be enforced.

## 3. `src-tauri/Cargo.toml` — feature and dependency

```toml
[dependencies]
unikit-bridge = { version = "0.14.0", features = ["tauri"] }
unikit-app = { path = "../unikit-app" }   # your core crate
```

## 4. `src-tauri/src/main.rs` — one-line registration

```rust
use unikit_bridge::tauri_support;

fn main() {
    let builder = tauri_support::register_with_events(
        unikit_app::package(),
        tauri::Builder::default(),
    );
    builder
        .run(tauri::generate_context!())
        .expect("failed to run tauri app");
}
```

- `register_with_events` is the production default: `register` + event push
  wiring (`Package::emit` → `unikit://{name}` Tauri events).
- `register(package, builder)` is the variant without event wiring.
- All commands are multiplexed through the single `unikit_dispatch` Tauri
  command — you never list commands on the Tauri side.

For an existing app that also has native Tauri commands, compose its handler with
the Unikit registration:

```rust
let builder = tauri_support::with_app_commands(
    tauri_support::register_with_events(unikit_app::package(), tauri::Builder::default()),
    tauri::generate_handler![greet, open_document],
);
```

`greet` and `open_document` are the app's existing `#[tauri::command]` functions.
Tauri's `.invoke_handler()` replaces the previous handler, so use
`with_app_commands` as the final handler installation. It preserves Unikit's
managed producer, events, and channels; the six production Unikit endpoints take
precedence over app commands. The profiling endpoint stays unavailable. The
helper also works after `register` and `register_dispatch`.

A missing `unikit_contract_hash` startup error now points to native registration
and handler replacement. Register with the matching Unikit version and rebuild
the host; use the composition helper when the app also installs native commands.

## 5. `src-tauri/tauri.conf.json` — enable the global API

The generated entry detects the IPC and event APIs lazily through the global
Tauri API. Turn it on inside `app`:

```json
{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "My App",
  "identifier": "dev.unikit.myapp",
  "app": {
    "withGlobalTauri": true
  }
}
```

(This is the actual shape used by
[`examples/tauri-calculator/src-tauri/tauri.conf.json`](../../examples/tauri-calculator/src-tauri/tauri.conf.json).)
Apps that do not want the global API can instead pass
`createTauriEngine({ invoke })` to `configure()` — see the
[transport guide §2 Tauri](./transport-guide.md).

## 6. Frontend — import and call

Install the adapter once, then import the generated entry:

```bash
bun add @unikit-bridge/rustra@0.19.0
```

```ts
// src/app.ts
import { addNumbers, subscribeEvent } from '../generated/tauri.js';

// Rust-side Package::emit arrives as a typed push event (no polling)
const unsubscribe = await subscribeEvent<{ value: number }>('calc.tick', (payload) => {
  console.log('tick', payload.value);
});

const result = await addNumbers({ a: 20, b: 22 }); // 42
```

The entry installs the engine lazily on first call — there is no
`configure()`, no invoke plumbing in app code. Build and run the app as usual
(`tauri dev` / `tauri build`).

## 7. Mobile (iOS/Android) — the lib/bin split

Desktop-only apps can stop at step 6. Tauri 2 mobile builds the app body as a
**library target** that the platform shell (Xcode project / Gradle project)
loads — a bin-only layout fails with `no library targets found`. The
[tauri-calculator example](../../examples/tauri-calculator/) is the reference
layout:

1. `src-tauri/Cargo.toml` declares the library target — `staticlib` for iOS,
   `cdylib` for Android, `rlib` so the desktop bin and tests keep linking:

   ```toml
   [lib]
   name = "unikit_tauri_calculator_lib"
   crate-type = ["staticlib", "cdylib", "rlib"]
   ```

2. Move the app body (the `register_with_events` call and everything around
   it) into a shared entry in the library, marked with Tauri's mobile entry
   attribute — `#[cfg_attr(mobile, tauri::mobile_entry_point)] pub fn run()`.
3. `src-tauri/src/main.rs` becomes a thin desktop wrapper that only calls
   `run()`; mobile boots through the same `run()` via the mobile entry point.
4. Scaffold the platform shells with `bunx tauri ios init` /
   `bunx tauri android init` (generated under `src-tauri/gen/`), then build
   with `tauri ios build` / `tauri android build`.

The unikit side needs nothing extra on mobile — the same
`tauri_support::register_with_events` registration runs inside the shared
entry. (`unikit_bridge::native_entry!` is the **React Native** path's
`unikit_mobile_init` contract; a Tauri mobile app does not use it.)

## Verify and troubleshoot

- `bunx --bun rustra doctor --config unikit.json` — checks the toolchain,
  manifest wiring, and generated-output freshness.
- First-call contract failure (`contract.mismatch`): the generated TS and the
  Rust binary were built from different schemas — re-run codegen and rebuild.
- Permissions/CSP for OS capabilities and the Tauri ACL are a separate layer:
  see the [platform permissions guide](../platform-permissions.md).
- Per-host capability differences (events, channels) are in the
  [compatibility matrix](../compatibility-matrix.md).
