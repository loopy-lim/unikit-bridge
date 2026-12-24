#!/usr/bin/env bash
set -euo pipefail

# Tauri 2.13 의 Linux 런타임은 gtk-rs 0.19(glib 0.22)로 올라가 GTK3/rust-unic 계열
# 어드바이저리가 더 이상 그래프에 없다(2026-12-24, tauri =2.13.1 상향 때 확인 —
# gtk/atk/gdk 0.19.0, glib 0.22.11, unic·proc-macro-error·chrono 는 lock 에서 제거).
# 남은 상류 예외는 basic-toml 하나다. 예외 집합은 정확히 유지한다 — 새 어드바이저리는
# informational·soundness 경고까지 전부 이 게이트에서 실패해야 한다.
tauri_upstream_advisories=(
  # askama_derive 0.16.1(tauri-codegen 경유, 0.16 최신)이 아직 basic-toml 을
  # 쓴다 — unmaintained 어드바이저리이고 askama 상위 해소까지 예외한다.
  # askama 가 basic-toml 을 떼는 버전이 나오면 즉시 이 예외를 제거한다.
  RUSTSEC-2026-0374 # basic-toml unmaintained via askama_derive (tauri-codegen)
)

audit_args=(--quiet --deny warnings)
for advisory in "${tauri_upstream_advisories[@]}"; do
  audit_args+=(--ignore "$advisory")
done

cargo audit --file Cargo.lock "${audit_args[@]}"
cargo audit --file fuzz/Cargo.lock --quiet --deny warnings

echo "Rust dependency audit clean: no actionable warnings or vulnerabilities"
