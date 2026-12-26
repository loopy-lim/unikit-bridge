---
'@unikit-bridge/rustra': minor
---

Regenerate with the updated CLI and runtime to call `addNumbers.batch(inputs)` alongside `addNumbers(input)`. Results preserve input order. Static React Native commands use one typed JSI batch when available. With an updated native adapter and Rust core, batches of 2–256 matching scalar commands use one Rust dispatch after a capability check. Inputs are encoded before dispatch and the first handler error stops execution without retrying earlier entries.

Ordinary concurrent calls also batch automatically on supported Bun FFI, React Native JSI and Tauri hosts. Each call keeps its own result or error. Rebuild the native host for support. Older hosts keep individual dispatch, and failed batches are never replayed.

New Node projects reuse one Rust process across calls. Idle NDJSON connections without codecs no longer keep scripts alive. Active polling subscriptions still require unsubscribe or `unikit.dispose()`. New `serve` hosts advertise `autoBatch: "settled-v1"`. Small concurrent Node calls now share a Rust request while keeping independent results and errors. Calls with cancellation signals or timeouts travel separately. Older hosts keep their existing protocol. JSON transports can receive optional invocation options as a third argument. When the Rust host advertises `batch: "invoke-v1"`, `invokeBatch` sends ordinary commands in a single request; older hosts keep per-entry dispatch.
