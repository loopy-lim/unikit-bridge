English | [한국어](rust-0.13-to-0.14.ko.md)

# Rust crates 0.13 → 0.14

The optional `tauri` feature now uses Tauri 2.13.1, which replaces the glib 0.18 dependency affected by [GHSA-wrw7-89jp-8q8g](https://github.com/advisories/GHSA-wrw7-89jp-8q8g). Tauri builds require Rust 1.92 or newer. The core still supports Rust 1.88.

1. Change `unikit-bridge` to `0.14.0` in both core and host manifests, including build dependencies. Update any direct `unikit-bridge-macros` dependency too. Keep the existing features. CLI 0.18 and earlier create `^0.13.1` manifests, so check projects scaffolded with them; CLI 0.19.0 creates `^0.14.0`.
2. If the host pins Tauri, use `=2.13.1`. Rebuild each workspace and commit its updated lockfile. On Linux, check `cargo tree -i glib` for other dependencies that still pull in 0.18.
3. Regenerate bindings and rebuild the app. Test a real command from the host. Existing wire contracts do not need to change.
