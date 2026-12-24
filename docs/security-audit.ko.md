[English](./security-audit.md)

# 보안 감사 (cargo audit) 상태

최종 확인: 2026-12-24 — **취약점 0 / 처리 가능한 경고 0**

## 게이트 정책

- `scripts/audit-rust.sh`는 취약점뿐 아니라 **새 unmaintained/unsound/yanked 경고도
  실패**시킨다 (`cargo audit --deny warnings`). 루트와 `fuzz/Cargo.lock`을 모두 검사한다.
- Tauri 2의 codegen 경로가 아직 피할 수 없는 `basic-toml` unmaintained 경고 1건만
  정확한 RUSTSEC ID로 예외 처리한다. 예외 밖의 새 경고는 자동으로 통과할 수 없다.
- 이 예외는 업스트림 교체 대기 목록이다. `askama`가 `basic-toml`을 떼면 즉시 ID를
  삭제한다. 과거의 GTK3/rust-unic/`proc-macro-error`/`chrono` 18건은 2026-12-24에
  Tauri 핀을 2.13.1로 올리면서(gtk-rs 0.19 / glib 0.22, `tauri-utils`에서 rust-unic
  제거) 폐기했다.

## Lockfile별 상태

| Lockfile            | 취약점 | 처리 가능한 경고 | 업스트림 예외     |
| ------------------- | ------ | ---------------- | ----------------- |
| 루트 (`Cargo.lock`) | 0      | 0                | 1 (Tauri 2, 아래) |
| `fuzz/Cargo.lock`   | 0      | 0                | 0                 |

(과거 `runner/template/backend`·`runner/template/desktop` lockfile 감사 항목은
runner/ 가 Lynx 제거로 삭제되어 제거됨 — 2026-08-20.)

## 해소 이력

| 항목                                          | 이전    | 이후         | RUSTSEC                                                              |
| --------------------------------------------- | ------- | ------------ | -------------------------------------------------------------------- |
| 레거시 와이어 의존성(이후 크레이트 자체 제거) | 0.8.16  | 0.8.18       | 2026-0233, 2026-0234, 2026-0235 (메모리 안전 3건)                    |
| quick-xml                                     | 0.39.4  | 0.41.0       | 2026-0194, 2026-0195 (DoS 2건)                                       |
| crossbeam-epoch                               | 0.9.18  | 0.9.20       | 2026-0204 (포인터 역참조)                                            |
| plist                                         | 1.9.0   | 1.10.0       | quick-xml 상승의 전제                                                |
| anyhow                                        | 1.0.102 | 1.0.103 이상 | 2026-0190 (downcast_mut soundness)                                   |
| atomic-polyfill                               | 포함    | 제거         | 2023-0089 (Postcard 기본 heapless-cas 비활성화)                      |
| bincode                                       | 2.0.1   | 제거         | 2025-0141 (필요한 v2 와이어를 자체 코덱으로 보존)                    |
| tauri                                         | 2.11.6  | 2.13.1       | 상류 예외 18건 폐기 (GTK3 0.18, rust-unic, proc-macro-error, chrono) |

그 행의 의존성(`examples/calculator`, RN 네이티브 경로)이 유일한 직접 의존이었으며,
이후 레거시 와이어 포맷과 함께 아예 제거됐다. `crates/unikit-bridge` 코어는 Frame 와이어를
수동으로 구현하며 서드파티 직렬화/아카이브 의존성을 갖지 않는다.

## Tauri 2 업스트림 예외와 경로

| 크레이트   | 경고 유형    | 유입 경로                                               |
| ---------- | ------------ | ------------------------------------------------------- |
| basic-toml | unmaintained | tauri-codegen → askama_derive 0.16.1 (템플릿 toml 파싱) |

`askama_derive` 0.16은 0.16 최신 릴리즈이고 여전히 `basic-toml`에 의존한다. 해소는
`askama` 상류 릴리즈 몫이므로 그때까지 예외를 유지한다.

영향 범위:

- `basic-toml`은 `unikit-tauri-calculator` 예제의 빌드타임 코드 생성자인
  `tauri-codegen` 통해서만 도달한다
- Unikit의 기본 FFI/JSI/N-API 배포물에는 Tauri 기능이 활성화되지 않으므로 그 의존성
  그래프에 포함되지 않는다
- Unikit 또는 Tauri 어댑터 코드는 이 경로로 런타임에 toml을 파싱하지 않는다

예외 ID는 `scripts/audit-rust.sh` 한 곳에서 관리하며, cargo-audit 게이트에서는
임의 패키지명이나 광범위한 경고 비활성화 정책으로 우회하지 않는다.
