# Release registry matrix

From 0.13.0, install `@unikit-bridge/rustra` for the CLI and all TypeScript entry points. Rust consumers depend on `unikit-bridge`; `unikit-bridge-macros` is an internal dependency. The read-only audit checks each registry entry independently.

```bash
fnm exec --using=22 node scripts/audit-release-registry.mjs \
  --output /tmp/unikit-m0/registry-audit.json \
  --artifact packages/rustra/native/cpp/UnikitJSIBridge.cpp \
  --artifact packages/rustra/native/android/unikit-jsi-jni.cpp \
  --artifact packages/rustra/native/ios/UnikitJSIModule.mm \
  --artifact examples/react-native-bare-calculator/generated/.unikit-generated.json
```

`--output receipt.json` writes the complete JSON receipt and a sibling `receipt.md`. `--artifact PATH` is repeatable. The command never publishes, installs, or extracts an archive to disk.

## Evidence contract

For npm, the audit reads the package document and records the exact workspace version, the `latest` dist-tag, `gitHead`, and the complete `dist` object. It validates the document shape, distinguishes an absent exact-version key from a present invalid value, checks the exact entry's package name and version, and requires an HTTPS tarball plus a valid SHA-1 `shasum` or SRI `integrity`. A package-level 404 or a well-formed document with a missing exact version is `unpublished`; a timeout, network failure, or malformed registry response is `query-error` and makes the command exit nonzero.

For crates.io, the audit validates each sparse-index entry with complete SemVer syntax, finds the exact workspace version and newest non-yanked version, and records whether the exact version is yanked. “Newest” includes a valid prerelease when SemVer precedence places it above all other non-yanked entries; it does not invent a stable-only policy distinct from the index. The audit downloads the exact `.crate` and verifies its SHA-256 against the index checksum. Only after checksum verification does it read the exact `<crate>-<version>/.cargo_vcs_info.json` path directly from the bounded in-memory tar archive. A timeout, query, malformed or truncated archive, missing VCS file, parse, or checksum failure makes the command exit nonzero.

Source relation is deliberately narrow:

| Relation    | Meaning                                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------------- |
| `exact`     | A full 40-hex registry revision equals the candidate `HEAD`, and crate VCS metadata is clean.               |
| `different` | Registry revision is present and differs from the candidate. This is a valid mixed or older release result. |
| `unknown`   | The registry lacks a full 40-hex revision, or crate VCS metadata is dirty. It is never treated as a match.  |

The candidate receipt includes `HEAD`, worktree dirty state, and UTC fetch time. Local artifact hashes identify only the named generated/native bytes. They do not prove registry contents, package installation, host integration, physical-device execution, or long-duration behavior.

## Snapshot: 2026-09-14 (pre-0.13.0)

Candidate `b1ed9aa422fb4e627131f02f67de9f50bdbfedf7` was dirty because the M0 worktree contained uncommitted work. All nine npm exact versions and all three crate exact versions were published and equal to their current `latest`; none of the exact crate versions was yanked. Every registry item reported source revision `30c73bd66159f4c777054527236573559c106c98`, classified as `different`. All three crate archive checksums matched the sparse index. The audit had no operational errors.

| npm package                   | Workspace / exact / latest     |
| ----------------------------- | ------------------------------ |
| `@unikit-bridge/bun`          | `0.10.0` / `0.10.0` / `0.10.0` |
| `@unikit-bridge/cli`          | `0.10.0` / `0.10.0` / `0.10.0` |
| `@unikit-bridge/devtools`     | `0.7.0` / `0.7.0` / `0.7.0`    |
| `@unikit-bridge/node`         | `0.10.0` / `0.10.0` / `0.10.0` |
| `@unikit-bridge/react`        | `0.8.0` / `0.8.0` / `0.8.0`    |
| `@unikit-bridge/react-native` | `0.9.0` / `0.9.0` / `0.9.0`    |
| `@unikit-bridge/tauri`        | `0.9.0` / `0.9.0` / `0.9.0`    |
| `@unikit-bridge/testing`      | `0.7.0` / `0.7.0` / `0.7.0`    |
| `@unikit-bridge/types`        | `0.10.0` / `0.10.0` / `0.10.0` |

| Crate label in archived receipt | Workspace / exact / latest     | Exact yanked | Archive checksum |
| ------------------------------- | ------------------------------ | ------------ | ---------------- |
| `unikit`                        | `0.10.0` / `0.10.0` / `0.10.0` | no           | verified         |
| `unikit-bridge-macros`          | `0.10.0` / `0.10.0` / `0.10.0` | no           | verified         |
| `unikit-bridge-naming`          | `0.10.0` / `0.10.0` / `0.10.0` | no           | verified         |

The reproducible run receipts are `/tmp/unikit-m0/registry-audit.json` and `/tmp/unikit-m0/registry-audit.md`. `/tmp` receipts are run artifacts and are not repository history.

[Repository JSON receipt](verification/evidence/2026-09-14-registry-audit.json) and [generated table](verification/evidence/2026-09-14-registry-audit.md) preserve this audit alongside the implementation.
