#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
cargo build --locked --manifest-path playground-core/Cargo.toml --target-dir ../target/site-playground --target wasm32-unknown-unknown --release
cp ../target/site-playground/wasm32-unknown-unknown/release/rustra_playground.wasm public/playground-engine.wasm
