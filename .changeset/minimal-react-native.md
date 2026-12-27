---
'@unikit-bridge/rustra': minor
---

New React Native projects created with `rustra init` or `rustra add` use a minimal static bridge by default. Handler panics return an `internal` error. Enable `text` and `chunks` separately with Cargo features, and use `forEachChunk` for sequential transfers of up to 64 KiB per call. Choose `--rn-profile full` for events, channels, workers, or runtime permission policies. Existing UniKit projects retain the full bridge unless explicitly migrated. React Native release builds now optimize Rust archives for size.
