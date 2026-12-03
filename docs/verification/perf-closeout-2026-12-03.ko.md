# 성능 측정 마감: 2026-12-03

Linux 후보는 `61692b6c` + 미커밋 작업 트리, 기준은 `git archive 61692b6c`다. Mac 결과는 같은 커밋 **단독**이며 Linux 후보와의 전후 비교가 아니다. 로컬 증빙 디렉터리는 `target/perf-closeout/`이다.

## Criterion: 게이트 실패

같은 Linux 호스트에서 6개 스위트의 기준·후보 바이너리를 별도 빌드한 다음 같은 CPU 집합(12–15), 같은 도구, CI 프로파일과 기본 샘플링으로 측정했다. 환경 기록과 기준 측정치를 보존한 상태에서 저장소의 `check-criterion-regression.mjs --max-regression 0.10`을 실행했다. **59개 중 27개가 예산을 초과했고 종료 코드는 1**이다. 기준선을 교체하지 않았다. 스위트 전체는 기준을 먼저, 후보를 나중에 측정했으므로 시간대별 부하의 영향을 분리하지 못한다.

| 경로                                                                   | 전체 게이트 평균 변화 | 같은 바이너리, 고정 코어 교차 재측정 |
| ---------------------------------------------------------------------- | --------------------: | -----------------------------------: |
| `tree_route/dfs/balanced31`                                            |               +30.32% |                               −0.52% |
| `type_scaling_dynamic_postcard/invoke_frame_dynamic_postcard/10_items` |               +27.70% |                               +0.23% |
| `complex_route/invoke_frame/optional_none`                             |               +25.03% |                               −4.30% |

위 표는 3개 대표 경로다. 최초 실패한 **27개 모두**를 CPU 14에 고정하고 경로당 5쌍씩 순서를 교대해 재측정했다. 실행별 평균의 중앙값 기준으로 10% 초과는 0건, 가장 큰 증가는 `tree_route/search/balanced255`의 +7.93%였다. 짧은 고정 코어 교차 실험은 공식 게이트와 측정 조건·판정 통계가 다르므로 게이트 실패를 통과로 바꾸지는 않는다. 코어·벤치 소스에 차이가 없다는 것만으로 최초 실패 원인은 확정할 수 없다. `criterion.sh`, `regression.md`, `paired.py`, `paired.jsonl`, `paired-other.jsonl`에 명령·결과를 남겼다.

## 실행 환경별 결과

- **Tauri Linux Release:** 실제 표시된 WebView의 `addNumbers` IPC를 실행했다. X11 5회, 실행별 절사 평균 중앙값 66.79 µs(65.04–74.93). Wayland + `WEBKIT_DISABLE_DMABUF_RENDERER=1` 5회, 76.57 µs(71.57–91.68). 회당 워밍업 100회 후 30,000회. 두 환경의 우열을 검증한 실험은 아니다. 기본 Wayland는 `webview-ready` 뒤 GDK 프로토콜 오류로 종료해 유효한 측정값이 없다. 증빙: `tauri-*.log`.
- **외부 HTTPS:** `https://index.crates.io/config.json`에 대한 실제 `doctor` HEAD 요청과 76바이트 JSON을 검증한 GET 요청. 순서를 교대하고 첫 라운드를 제외한 각 10회 중앙값은 Node HEAD 3.55 ms / GET 3.73 ms, Bun HEAD 3.27 ms / GET 3.38 ms. 이 호스트의 연결 재사용 허용 조건이며 임의 앱 서버나 대용량 파일의 성능을 뜻하지 않는다. `http.mjs`, `http-{node,bun}.jsonl`, 별도 프로세스의 DNS·TCP·TLS 구간은 `http-cold.txt`.
- **Bun JSON FFI:** `scripts/transport-bench.mjs`를 현행 `unikit_ffi_invoke_json_into_len`으로 전환했다. 결과값 100을 검증한 후 release subprocess·JSON caller buffer·Frame 모두 실행됐다. 제거된 C-string ABI 자체의 속도는 측정하지 않았다. `transport-final.log`.
- **Android:** Android 15/API 35 x86_64 전용 에뮬레이터에서 현재 작업 트리의 RN/Hermes Release 앱을 5회 실행해 매번 결과 동등성을 확인했다. 덧셈은 Rustra/Nitro 시간 비율 중앙값 1.16, 1 MiB는 0.39–2.90으로 방향 불안정. 온라인 ADB 실기기는 없었다. `android/REPORT.md` 및 `android/run-{1..5}/receipt.json`.
- **macOS HEAD:** M1 Max/macOS 26.6.2에서 소스 수정→dylib 교체 5회 중앙값 2.753초(2.644–2.762). Swift→Rust는 출력 100을 확인한 Frame 네 경로에서 실행별 평균 중앙값이 할당·해제 102.09 ns, 재사용 버퍼 51.24 ns, 크기 조회 후 호출 126.34 ns, stack-first 44.20 ns. 원본 Swift 래더 전체는 삭제된 세 심볼 때문에 링크 실패했다. Frame 블록만 분리한 측정이며 원본 전체 통과가 아니다.
- **iOS HEAD:** iPhone 17 / iOS 26.4.1 전용 시뮬레이터, Release/Hermes 5회에서 출력 동등성 확인. 덧셈 호출의 실행 평균 중앙값은 Rustra 2.89 µs(2.81–2.96), Nitro 2.57 µs(2.55–2.63). 연결된 iPhone은 오프라인이라 실기기 미측정. Mac 원본 로그는 해당 머신의 `/private/tmp/unikit-head.kKPbdm/`에 있다.

## 마감 재검증

- **Criterion:** 최초 기록과 별개로 59개 전부를 다시 측정했다. 각 경로의 기준 바이너리 직후 후보 바이너리를 같은 CPU 14에서 실행하고, 기본 Criterion 샘플링과 기존 10% 판정기를 사용했다. 57개 통과, 2개 초과로 종료 코드 1이다. `dynamic_registry_register/register/echo_tier3`는 +36.82%(95% CI +28.88~~44.78%), `tree_route/resident/balanced8191`은 +18.75%(+14.24~~23.96%)였다. 두 벤치 모두 기준·후보 ELF의 `.text` SHA-256이 경로별로 일치했다. 코드 변경이 원인임을 입증하지 못했으며, 측정 실패 판정을 무효화하지 않는다. 원본: `recheck/regression.md`, `recheck/paired-full.py`.
- **Tauri:** Linux Wayland 기본 경로에서 이전과 동일한 GDK 오류를 확인했다. 새 `--wayland-fallback`으로만 남은 시간 안에 DMA-BUF를 끄고 한 번 재실행한다. 실제 Release 창이 `visible`·포커스 상태에서 정확성 검증을 통과했고 각 결과에 `rendererFallback`이 기록됐다. 이 결과는 기본 Wayland 통과가 아니다. 러너 테스트 12개 통과. 원본: `recheck/wayland.log`.
- **Swift:** `scripts/swift-ffi-bench/Benchmark.swift`에서 제거된 ABI를 참조하던 행을 없애고 현재 JSON 호출·해제 쌍을 사용하도록 수정했다. Mac에서 `make build` 및 `make -s benchmark-json` 5회 성공, 매번 JSON 2개·Frame 4개 경로의 출력 100을 확인했다. Linux 작업 트리 파일은 Mac 검증본과 SHA-256 `aa0fb4407d738e2f61c365a038e1b95a401365bc1da4885afea817467386bdca`가 같다. 과거의 C-string 행과 새 JSON 행은 다른 측정이다. Mac 영수증: `/private/tmp/unikit-head.kKPbdm/swift-fixed.VX8TdX/run-{1..5}.json`.

이번 결과는 성능 게이트나 실기기 릴리스 승인이 아니다. 남은 실기기 측정에는 사용 가능한 iPhone·Android 단말과 해당 후보 빌드를 실행할 권한이 필요하다.
