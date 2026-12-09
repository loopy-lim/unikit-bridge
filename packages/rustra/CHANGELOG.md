# @unikit-bridge/rustra

## 0.15.0

### Minor Changes

- ee3d7be: The bridge CLI is now `rustra`, without an `unikit` alias. After upgrading, replace `unikit` with `rustra` in shell commands and package scripts (including previously scaffolded projects). The package name, `unikit.json`, generated client API and `UNIKIT_*` environment variables are unchanged. The `unikit` command is reserved for UniKit Starter; the already-published 0.13.0 bridge still uses its original binary name.

### Patch Changes

- b6ca25e: `unikit doctor` now preserves literal `|` characters in manifest paths when reporting that host sections reference different Rust backends.

## 0.14.0

### Minor Changes

- 5e0e8c2: `unikit doctor` gains the `cargo.panic_strategy` check: it warns with a `fix:` line when a reachable Cargo profile sets `panic = "abort"`, because safety contract S1 can only contain handler panics under `panic = "unwind"`. Generated `commands.ts` now carries the same precondition in the `InvokeOptions` JSDoc. The Rust core exports `unikit_bridge::panic_strategy::PANIC_UNWIND` so hosts can pin the strategy the core was compiled with.
