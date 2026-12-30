[English](rust-0.13-to-0.14.md) | 한국어

# Rust 크레이트 0.13 → 0.14

선택 기능 `tauri`는 Tauri 2.13.1을 사용해 [GHSA-wrw7-89jp-8q8g](https://github.com/advisories/GHSA-wrw7-89jp-8q8g)의 영향을 받는 glib 0.18을 교체합니다. Tauri 빌드는 Rust 1.92 이상이 필요합니다. 코어는 계속 Rust 1.88을 지원합니다.

1. 코어와 호스트의 `Cargo.toml`에서 빌드 의존성을 포함해 `unikit-bridge`를 `0.14.0`으로 올리세요. 직접 지정한 `unikit-bridge-macros`도 함께 올리고 기존 기능은 유지하세요. CLI 0.18은 `^0.13.1`로 생성하므로 새 프로젝트도 확인하세요.
2. 호스트에서 Tauri 버전을 고정한다면 `=2.13.1`을 쓰세요. 워크스페이스별로 다시 빌드하고 변경된 잠금 파일도 커밋하세요. Linux에서 `cargo tree -i glib`로 다른 의존성이 0.18을 가져오는지 확인하세요.
3. 바인딩을 다시 생성하고 앱을 빌드한 뒤 호스트에서 실제 명령을 호출하세요. 기존 통신 규약은 바꾸지 않아도 됩니다.
