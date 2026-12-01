# @unikit-bridge/rustra

## 0.14.0

### Minor Changes

- 5e0e8c2: `unikit doctor` gains the `cargo.panic_strategy` check: it warns with a `fix:` line when a reachable Cargo profile sets `panic = "abort"`, because safety contract S1 can only contain handler panics under `panic = "unwind"`. Generated `commands.ts` now carries the same precondition in the `InvokeOptions` JSDoc. The Rust core exports `unikit_bridge::panic_strategy::PANIC_UNWIND` so hosts can pin the strategy the core was compiled with.
