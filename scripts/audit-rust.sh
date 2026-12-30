#!/usr/bin/env bash
set -euo pipefail

# askama_derive still depends on unmaintained basic-toml through tauri-codegen.
cargo audit --file Cargo.lock --quiet --deny warnings --ignore RUSTSEC-2026-0374
cargo audit --file fuzz/Cargo.lock --quiet --deny warnings

echo "Rust dependency audit clean: no actionable warnings or vulnerabilities"
