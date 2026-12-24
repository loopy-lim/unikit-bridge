English | [한국어](./security-audit.ko.md)

# Security audit (cargo audit) status

Last verified: 2026-12-24 — **0 vulnerabilities / 0 actionable warnings**

## Gate policy

- `scripts/audit-rust.sh` fails not only on vulnerabilities but also on **new
  unmaintained/unsound/yanked warnings** (`cargo audit --deny warnings`). It checks
  both the root and `fuzz/Cargo.lock`.
- Only the single `basic-toml` unmaintained warning that Tauri 2's codegen path
  cannot avoid yet is excepted by exact RUSTSEC ID. New warnings outside the
  exceptions can never pass automatically.
- The exception is on the upstream-replacement watchlist: remove the ID as soon
  as `askama` drops `basic-toml`. The former 18 GTK3/rust-unic/`proc-macro-error`/
  `chrono` IDs were retired on 2026-12-24 when the Tauri pin moved to 2.13.1 (gtk-rs
  0.19 / glib 0.22, no rust-unic in `tauri-utils`).

## Status per lockfile

| Lockfile            | Vulnerabilities | Actionable warnings | Upstream exceptions |
| ------------------- | --------------- | ------------------- | ------------------- |
| root (`Cargo.lock`) | 0               | 0                   | 1 (Tauri 2, below)  |
| `fuzz/Cargo.lock`   | 0               | 0                   | 0                   |

(The past `runner/template/backend` and `runner/template/desktop` lockfile audit
entries were removed when runner/ was deleted along with Lynx — 2026-08-20.)

## Resolution history

| Item                                  | Before  | After    | RUSTSEC                                                                         |
| ------------------------------------- | ------- | -------- | ------------------------------------------------------------------------------- |
| legacy wire dep (crate since removed) | 0.8.16  | 0.8.18   | 2026-0233, 2026-0234, 2026-0235 (3 memory safety)                               |
| quick-xml                             | 0.39.4  | 0.41.0   | 2026-0194, 2026-0195 (2 DoS)                                                    |
| crossbeam-epoch                       | 0.9.18  | 0.9.20   | 2026-0204 (pointer dereference)                                                 |
| plist                                 | 1.9.0   | 1.10.0   | prerequisite of the quick-xml bump                                              |
| anyhow                                | 1.0.102 | 1.0.103+ | 2026-0190 (downcast_mut soundness)                                              |
| atomic-polyfill                       | present | removed  | 2023-0089 (Postcard default heapless-cas disabled)                              |
| bincode                               | 2.0.1   | removed  | 2025-0141 (required v2 wire preserved in our own codec)                         |
| tauri                                 | 2.11.6  | 2.13.1   | retired 18 upstream exceptions (GTK3 0.18, rust-unic, proc-macro-error, chrono) |

The dependency in that row (`examples/calculator`, the RN native path) was the
only direct one, and it has since been dropped outright together with the legacy
wire formats; the `crates/unikit-bridge` core implements the Frame wire by hand and
takes no third-party serialization/archive dependency.

## Tauri 2 upstream exceptions and paths

| Crate      | Warning type | Entry path                                                   |
| ---------- | ------------ | ------------------------------------------------------------ |
| basic-toml | unmaintained | tauri-codegen → askama_derive 0.16.1 (template toml parsing) |

`askama_derive` 0.16 is the newest 0.16 release and still depends on `basic-toml`;
the fix is an upstream `askama` release, so the exception stays until then.

Impact scope:

- `basic-toml` is reached only through `tauri-codegen`, the build-time code
  generator of the `unikit-tauri-calculator` example
- Unikit's default FFI/JSI/N-API deliverables do not enable Tauri features, so the
  crate is not part of their dependency graphs
- No Unikit or Tauri adapter code parses toml at runtime through this path

The exception IDs are managed in a single place, `scripts/audit-rust.sh`, and the
cargo-audit gate never works around them with arbitrary package names or broad
warning-suppression policies.
