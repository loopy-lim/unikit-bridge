---
'@unikit-bridge/rustra': minor
---

Regenerate with the updated CLI and runtime to call `addNumbers.batch(inputs)` alongside `addNumbers(input)`. Results preserve input order. Static React Native commands use one typed JSI batch when available. With an updated native adapter and Rust core, batches of 2–256 matching scalar commands use one Rust dispatch after a capability check. Inputs are encoded before dispatch and the first handler error stops execution without retrying earlier entries.

New Node projects reuse one Rust process across calls. Call `unikit.dispose()` at shutdown. Existing configurations keep their transport. When the Rust host advertises `batch: "invoke-v1"`, `invokeBatch` sends ordinary commands in a single request; older hosts keep per-entry dispatch.
