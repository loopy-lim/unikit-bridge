/// Whether this crate was compiled with `panic = "unwind"`.
///
/// Safety contract S1 (docs/safety-contract.md) contains handler panics with
/// `catch_unwind`; under `panic = "abort"` a panicking handler aborts the process
/// instead of returning an `internal: panic — …` error frame. The profile that
/// builds the final host binary decides this, so a host can pin the precondition:
///
/// ```
/// assert!(unikit_bridge::panic_strategy::PANIC_UNWIND, "S1 panic containment needs panic = \"unwind\"");
/// ```
pub const PANIC_UNWIND: bool = cfg!(panic = "unwind");
