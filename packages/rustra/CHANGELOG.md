# @unikit-bridge/rustra

## 0.19.0

### Minor Changes

- ff90679: New scaffolds use unikit-bridge 0.14. Update both the core and host manifests in existing apps. The optional Tauri feature now requires Rust 1.92 and Tauri 2.13.1 to pick up the glib security fix. The core still supports Rust 1.88.

## 0.18.0

### Minor Changes

- 9e77d0d: Start new projects with `add(20, 22)` in `src/commands.rs`. Reuse verified Node/Bun setup outputs on subsequent starts, avoid unnecessary Rust and client rebuilds in development, and inspect transports with `rustra doctor`. Use `doctor --probe` only with a trusted Node debug binary.

  New persistent Node scaffolds negotiate binary Frame calls for concurrent work. They use NDJSON for repeated isolated calls, legacy hosts and unsupported inputs. Minimal React Native scaffolds batch small synchronous calls, share response storage, and support frame-budgeted chunk transfers. Regenerate and rebuild native modules together. Existing Rust source is not overwritten by codegen.

## 0.17.0

### Minor Changes

- 7fb4114: New React Native projects created with `rustra init` or `rustra add` use a minimal static bridge by default. Handler panics return an `internal` error. Enable `text` and `chunks` separately with Cargo features, and use `forEachChunk` for sequential transfers of up to 64 KiB per call. Choose `--rn-profile full` for events, channels, workers, or runtime permission policies. Existing UniKit projects retain the full bridge unless explicitly migrated. React Native release builds now optimize Rust archives for size.

## 0.16.0

### Minor Changes

- d1b01e9: Regenerate with the updated CLI and runtime to call `addNumbers.batch(inputs)` alongside `addNumbers(input)`. Results preserve input order. Static React Native commands use one typed JSI batch when available. With an updated native adapter and Rust core, batches of 2–256 matching scalar commands use one Rust dispatch after a capability check. Inputs are encoded before dispatch and the first handler error stops execution without retrying earlier entries.

  Ordinary concurrent calls also batch automatically on supported Bun FFI, React Native JSI and Tauri hosts. Each call keeps its own result or error. Rebuild the native host for support. Older hosts keep individual dispatch, and failed batches are never replayed.

  New Node projects reuse one Rust process across calls. Idle NDJSON connections without codecs no longer keep scripts alive. Active polling subscriptions still require unsubscribe or `unikit.dispose()`. New `serve` hosts advertise `autoBatch: "settled-v1"`. Small concurrent Node calls now share a Rust request while keeping independent results and errors. Calls with cancellation signals or timeouts travel separately. Older hosts keep their existing protocol. JSON transports can receive optional invocation options as a third argument. When the Rust host advertises `batch: "invoke-v1"`, `invokeBatch` sends ordinary commands in a single request; older hosts keep per-entry dispatch.

- 425055e: Import commands from the generated entry point across Node, Bun, React Native and Tauri. `rustra add` previews integration into existing apps. New scaffolds register plain Rust functions annotated with `#[unikit::export]` and require `unikit-bridge` and `unikit-bridge-macros` 0.13.1 or later in the 0.13 line. Publish both crates before distributing these templates.

  `rustra dev` rebuilds before publishing client changes, repairs missing generated files, and reconnects compatible Node and Bun debug runtimes without replaying calls. Restart after contract changes and rebuild native apps as before.

  React's `useUnikit` shares and caches only explicitly marked `#[unikit::export(query)]` reads. Other commands run on `execute()`.

- d156aa9: Add `withResident` for scoped handle cleanup and forward optional wire batches on Node and Bun JSON transports. Reduce copying for fragmented Node responses and encode fixed-width boolean and float collections in contiguous buffers.

### Patch Changes

- 9aa21ef: Prevent overlapping Bun event drains when subscribers join during a poll. Ignore Kache incremental build artifacts when a Cargo target directory also contains development sources.

## 0.15.0

### Minor Changes

- ee3d7be: The bridge CLI is now `rustra`, without an `unikit` alias. After upgrading, replace `unikit` with `rustra` in shell commands and package scripts (including previously scaffolded projects). The package name, `unikit.json`, generated client API and `UNIKIT_*` environment variables are unchanged. The `unikit` command is reserved for UniKit Starter; the already-published 0.13.0 bridge still uses its original binary name.

### Patch Changes

- b6ca25e: `unikit doctor` now preserves literal `|` characters in manifest paths when reporting that host sections reference different Rust backends.

## 0.14.0

### Minor Changes

- 5e0e8c2: `unikit doctor` gains the `cargo.panic_strategy` check: it warns with a `fix:` line when a reachable Cargo profile sets `panic = "abort"`, because safety contract S1 can only contain handler panics under `panic = "unwind"`. Generated `commands.ts` now carries the same precondition in the `InvokeOptions` JSDoc. The Rust core exports `unikit_bridge::panic_strategy::PANIC_UNWIND` so hosts can pin the strategy the core was compiled with.
