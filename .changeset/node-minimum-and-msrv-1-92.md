---
'@unikit-bridge/rustra': minor
---

`@unikit-bridge/rustra` now requires Node.js 22 or newer (`engines.node >= 22`; Node 18 and 20 are end-of-life). The CLI `doctor` reports Rust 1.92 as the minimum supported Rust version, matching the crates' MSRV. The package is built and tested with TypeScript 6.0 and Bun 1.5; generated clients and the wire contract are unchanged.
