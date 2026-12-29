[English](./README.md)

# rustra 문서

`rustra`(`unikit-bridge`)는 Rust 패키지를 한 번 정의하면 **Node.js**, **Bun**, **Tauri**, **React Native**(iOS / Android)용 타입 안전 TypeScript 클라이언트를 자동 생성하는 브릿지 프레임워크입니다(`@unikit-bridge/rustra@0.17.0` · Rust 크레이트 `0.13.1`).

## 배우기

처음 방문했다면 아래 세 단계를 순서대로 실행해 빌드와 호출 흐름을 먼저 익히세요.

1. [첫 Rust 명령 호출하기](learn.ko.md) — `rustra init --setup`으로 프로젝트를 만들고 `echo`를 호출한 뒤 Rust 응답을 바꿔 봅니다.
2. [계산기 만들기](getting-started.ko.md#2-최소-예제-calculator) — 입력·출력 구조체를 직접 정의하고 오류 처리와 생성 파일을 확인합니다.
3. [이벤트와 채널](events-and-channels.ko.md) — 작업 진행률과 푸시 알림을 Rust에서 TypeScript로 전달합니다.

## 목적별 시작 경로

지금 하려는 작업에 맞는 문서에서 시작해 다음 단계로 이어 가세요.

| 하려는 작업                                         | 여기서 시작                                                                           | 다음 행동                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 로컬에서 첫 Rust ↔ TypeScript 호출 실행             | [첫 Rust 명령 호출하기](learn.ko.md)                                                  | [10분 요약](getting-started.ko.md#10분-요약)                                                   |
| Node.js 또는 Bun에서 Rust 코어 연결                 | [설치 및 프로젝트 만들기](getting-started.ko.md#1-설치)                               | [전송 방식 선택](extending/transport-guide.ko.md) → [벤치마크 읽기](benchmarks.ko.md)          |
| 기존 Tauri v2 데스크톱 앱에 Rust 코어 연결          | [Tauri 설정 가이드](extending/tauri-setup.ko.md)                                      | [플랫폼 권한 확인](platform-permissions.ko.md) → [이벤트와 채널](events-and-channels.ko.md)    |
| React Native(Expo / bare) 모바일 앱에 JSI 코어 연결 | [React Native 설정 가이드](extending/react-native-setup.ko.md)                        | [호환성 매트릭스](compatibility-matrix.ko.md) → [복잡 데이터 codec](complex-codecs.ko.md)      |
| 매크로 없이 기존 Rust 함수 바로 등록                | [일반 함수 등록](function-registration.ko.md)                                         | [Rust API 가이드](rust-api-guide.ko.md) → [동기 명령 바인딩](synchronous-bindings.ko.md)       |
| 설치 막힘·오류 코드·스키마 호환성 해결              | [개발 허들 가이드](development-hurdles.ko.md)                                         | [오류 코드](error-codes.ko.md) → [계약 마이그레이션 가이드](migration-guide.ko.md)             |
| 배치 처리량·와이어 포맷·FFI 안전성 검토             | [벤치마크](benchmarks.ko.md) · [와이어 포맷](wire-format.ko.md)                       | [안전 계약](safety-contract.ko.md) → [위협 모델](threat-model.ko.md)                           |

## 사용자 문서

- **시작과 개념:** [첫 Rust 명령 호출](learn.ko.md) · [시작하기](getting-started.ko.md) · [아키텍처](architecture.ko.md) · [용어집](glossary.ko.md)
- **호스트 연결:** [전송 방식 선택](extending/transport-guide.ko.md) · [Tauri 설정](extending/tauri-setup.ko.md) · [React Native 설정](extending/react-native-setup.ko.md) · [UniFFI 바인딩](extending/uniffi-bindings.ko.md) · [플랫폼 권한](platform-permissions.ko.md) · [새 호스트 추가](extending/adding-host.ko.md)
- **Rust API와 와이어:** [Rust 매크로와 빌더](rust-api-guide.ko.md) · [일반 함수 등록](function-registration.ko.md) · [이벤트와 채널](events-and-channels.ko.md) · [동기 명령 바인딩](synchronous-bindings.ko.md) · [복잡 데이터 codec](complex-codecs.ko.md) · [동적 개발 티어](dev-tier.ko.md) · [와이어 포맷](wire-format.ko.md) · [타입 매핑](getting-started.ko.md#8-typescript-타입-매핑)
- **문제 해결과 업그레이드:** [개발 허들 가이드](development-hurdles.ko.md) · [오류 코드](error-codes.ko.md) · [레지스트리 온보딩](registry-onboarding.ko.md) · [계약 변경 가이드](migration-guide.ko.md) · [버전 정책](versioning-policy.ko.md)
- **성능과 검증:** [호환성 매트릭스](compatibility-matrix.ko.md) · [벤치마크](benchmarks.ko.md) · [호환성 계약](compatibility-contract.ko.md) · [안전 계약](safety-contract.ko.md)

계획·리서치·PR 메모·내부 문서·워크플로 산출물은 [docs/dev](dev/README.md)에 보관하며 방문자 문서에는 포함하지 않습니다.

## UniKit 패밀리와 UniKit Engine

`rustra`는 [UniKit](https://unikit.ll3.kr/) 패밀리에서 Node.js·Bun·Tauri·React Native(iOS / Android)용 Rust-TypeScript 브릿지 생성을 맡는 도구입니다.

- **[UniKit Engine](https://unikit.ll3.kr/engine)**([Engine 문서](https://unikit.ll3.kr/docs?topic=engine))은 **독립 제품**으로, **기존 bare React Native 앱을 WebView 없이 실행하는 macOS·Linux용 런타임**입니다.
- 제품 경계: UniKit Engine은 `rustra`의 호스트 어댑터와는 별개 제품이며, 별도 검증 전까지 **`rustra`와의 호환성이나 결합 실행을 보장하지 않습니다**.

## API 레퍼런스(TypeDoc)

`@unikit-bridge/rustra` 서브패스마다 브라우징 가능한 생성 API 레퍼런스가 있습니다.
커밋되지 않고 아직 호스팅되지 않는 로컬 빌드 산출물이므로, 정확한 표면이
필요할 때(예: `@unikit-bridge/rustra/types`의 `EngineClient` 계약) 생성합니다.

```bash
bun install
bun run docs:api     # typedoc → docs/api/
open docs/api/index.html
```

- 진입점과 옵션은 [`typedoc.json`](../typedoc.json)에 있습니다 — `packages/rustra/src/{types,node,bun,tauri,react-native,react,testing,devtools}/index.ts`.
- 출력 디렉터리 `docs/api/`는 gitignore됩니다 — 빌드 산출물이지 손글 문서가 아니며, [아키텍처 개요](architecture.ko.md)가 그 위의 큐레이션 진입층입니다.

## 전체 문서 목록

| 문서                                                                                                                                                                                                                                                              | 대상   | 내용                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [첫 Rust 명령 호출하기](learn.ko.md)                                                                                                                                                                                                                              | 사용자 | 5분 `echo` 실습: 스캐폴드 생성, 호출, Rust 수정 후 재실행                                                                                                                                      |
| [아키텍처 개요](architecture.ko.md)                                                                                                                                                                                                                               | 전체   | 데이터 흐름, `EngineClient` 계약, transport 분리 원칙                                                                                                                                          |
| [시작하기](getting-started.ko.md)                                                                                                                                                                                                                                 | 사용자 | 설치, 최소 예제, TS 통합, 에러 처리, adapter 선택, 실행                                                                                                                                        |
| [이벤트·채널](events-and-channels.ko.md)                                                                                                                                                                                                                          | 사용자 | `.event::<T>` 선언, 생성 `events.ts`, 호스트별 `subscribeEvent`/`createChannel`                                                                                                                |
| [개발 허들 가이드](development-hurdles.ko.md)                                                                                                                                                                                                                     | 사용자 | `doctor`, 통합 codegen/dev, drift 게이트, native/prebuilt 경계, mock 엔진, CLI 형태                                                                                                            |
| [Transport 교체 가이드](extending/transport-guide.ko.md)                                                                                                                                                                                                          | 사용자 | Bun FFI, Node napi-rs 교체, 선택 기준                                                                                                                                                          |
| [React Native 셋업](extending/react-native-setup.ko.md)                                                                                                                                                                                                           | 사용자 | JSI 네이티브 모듈, minimal vs full 프로파일, iOS/Android 빌드, BenchmarkApp                                                                                                                    |
| [Tauri 셋업](extending/tauri-setup.ko.md)                                                                                                                                                                                                                         | 사용자 | 기존 Tauri 앱에 unikit 얹기 — 변경 5개 파일을 순서대로                                                                                                                                         |
| [새 Host 추가 가이드](extending/adding-host.ko.md)                                                                                                                                                                                                                | 사용자 | adapter 만들기, Rust 진입점 선택, 테스트 추가                                                                                                                                                  |
| [UniFFI 바인딩 가이드](extending/uniffi-bindings.ko.md)                                                                                                                                                                                                           | 사용자 | UniFFI로 만드는 타입 안전 Kotlin/Swift 바인딩 — transport 선택, `uniffi` 설정, 코드젠 흐름, 에러 모델, 갈림, 버전 고정                                                                         |
| [동적 개발 티어](dev-tier.ko.md) ([English](dev-tier.md))                                                                                                                                                                                                         | 사용자 | `invokeLoose` 프로토타이핑, 카탈로그 밖 토큰 실험, 게이트 프로파일                                                                                                                             |
| [Crate 및 Package 구조](dev/internal/crate-structure.ko.md)                                                                                                                                                                                                       | 기여자 | 각 crate/package 책임, 빌드 의존성                                                                                                                                                             |
| [TypeScript 코드 생성](dev/internal/codegen.ko.md)                                                                                                                                                                                                                | 기여자 | codegen 파이프라인, 타입 매핑, 제한사항                                                                                                                                                        |
| [테스트 구조](dev/internal/testing.ko.md)                                                                                                                                                                                                                         | 기여자 | 테스트 계층, 스크립트 체인, host별 상태                                                                                                                                                        |
| [호환성 계약](compatibility-contract.ko.md) ([English](compatibility-contract.md))                                                                                                                                                                                | 기여자 | `EngineClient` 안정 계약, runtime acceptance gates                                                                                                                                             |
| [호환성 매트릭스](compatibility-matrix.ko.md)                                                                                                                                                                                                                     | 사용자 | 기능(signal/취소/배치/이벤트) × 어댑터 지원 표 — 실험적 scriptc 호스트 포함. 실행 가능한 scriptc 예제는 [calculator](../examples/calculator/README.ko.md)의 "scriptc 네이티브 FFI" 섹션에 있다 |
| [와이어 포맷](wire-format.ko.md)                                                                                                                                                                                                                                  | 전체   | Frame 프로토콜의 실체, 티어별 바이트, 수치 인용 규칙                                                                                                                                           |
| [용어집](glossary.ko.md) ([English](glossary.md))                                                                                                                                                                                                                 | 전체   | 과적합 용어의 표기 표준·의미 구분(Frame, 와이어/dev 티어, hot-core, host, snapshot, gate)                                                                                                      |
| [검증 체크리스트](verification-checklist.ko.md)                                                                                                                                                                                                                   | 기여자 | 증거 수준 표를 뒷받침하는 호스트별 수동 검증 기록 양식                                                                                                                                         |
| [계약 마이그레이션 가이드](migration-guide.ko.md)                                                                                                                                                                                                                 | 전체   | 스키마 breaking change 검출(`rustra diff`)·해결 레시피·롤아웃 순서                                                                                                                             |
| [마이그레이션 노트](migrations/0.3-to-0.4.ko.md), [0.5→0.6](migrations/0.5-to-0.6.ko.md), [post-0.9 Frame·감사](migrations/post-0.9-frame-and-audit.ko.md), [0.11→0.12](migrations/0.11-to-0.12.ko.md), [0.16→0.17](migrations/0.16-to-0.17.ko.md), [패키지 통합](migrations/package-consolidation.ko.md) | 사용자 | unikit 마이너 버전을 건너뛰거나 npm 패키지를 통합할 때의 단계별 노트                                                                                                                           |
| [Rust API 가이드](rust-api-guide.ko.md)                                                                                                                                                                                                                           | 사용자 | `#[command]`/`#[bridge_type]`/`build!` 매크로, Package/Builder API                                                                                                                             |
| [동기 명령 바인딩](synchronous-bindings.ko.md) ([English](synchronous-bindings.md))                                                                                                                                                                               | 사용자 | `bindSync` 실행 자격, 동결 레지스트리·codec 식별 정보, 수명 주기, 오류·한도                                                                                                                    |
| [에러 코드](error-codes.ko.md) ([English](error-codes.md))                                                                                                                                                                                                        | 전체   | `UnikitErrorCode` 전체 표 — 코드, 발급 계층, retryable, JSON 폴백 동작, TS↔Rust 동기화 게이트                                                                                                  |
| [일반 함수 등록](function-registration.ko.md) ([English](function-registration.md))                                                                                                                                                                               | 사용자 | `PackageBuilder::function`/`try_function`으로 매크로 없이 일반 Rust 함수 연결 — 0~12 인자, 위치 인자 TS 클라이언트, `#[command]`와의 저작 모델 비교 표                                         |
| [레지스트리 온보딩](registry-onboarding.ko.md) ([English](registry-onboarding.md))                                                                                                                                                                                | 사용자 | 발행된 `@unikit-bridge/rustra` 패키지 설치 — 소비자 게이트, 호환 호스트 핀, CI 검증                                                                                                            |
| [벤치마크](benchmarks.ko.md)                                                                                                                                                                                                                                      | 전체   | 어댑터별 성능 비교, 오버헤드 분석, 페이로드 확장성                                                                                                                                             |
| [성능 종합 평가](performance-evaluation.ko.md) ([English](performance-evaluation.md))                                                                                                                                                                             | 기여자 | 2026-09-24 전체 재실측 보고 — 후속 후보(E1/A2/rn-experiment) 상태, 시뮬레이터 참고 수치, 기기 A/B 런북 링크                                                                                    |
| [측정 런북](measurement-runbook.ko.md) ([English](measurement-runbook.md))                                                                                                                                                                                        | 기여자 | E1 owned 핸드오프 · A2 emit 전환 · rn-experiment 버퍼의 실행 가능한 실기기 A/B 플랜 — 프로토콜, 명령, 수화물 경로, 채택/기각·롤백 기준                                                         |
| [복잡 데이터 codec](complex-codecs.ko.md)                                                                                                                                                                                                                         | 사용자 | recursive map/enum/Option wire, limits, RN 경계                                                                                                                                                |
| [플랫폼 권한 가이드](platform-permissions.ko.md)                                                                                                                                                                                                                  | 사용자 | 플랫폼별 OS 권한 소관(iOS/Android/Windows/macOS), Tauri ACL vs unikit capability, 디바이스 역량 계약(`#[command(device(...))]`, `getDeviceStatus`)                                             |
| [위협 모델](threat-model.ko.md)                                                                                                                                                                                                                                   | 기여자 | STRIDE 분석, 신뢰 경계, 코드 기반 완화 매핑, 미해결 간극                                                                                                                                       |
| [라이브러리 작성자 규칙](library-author-rules.ko.md) ([English](library-author-rules.md))                                                                                                                                                                         | 기여자 | 작성자 측 규칙: 워커 풀 async 핸들러, Rust 폴링 금지, 호스트별 채널 스레드 규칙, 취소·retryable 계약                                                                                           |
| [보안 감사](security-audit.ko.md)                                                                                                                                                                                                                                 | 기여자 | lockfile 취약점/경고 상태, 해소 이력                                                                                                                                                           |
| [릴리즈 절차](release-procedure.ko.md)                                                                                                                                                                                                                            | 기여자 | changeset 발행 절차, 버전 관리                                                                                                                                                                 |
| [릴리즈 매트릭스](release-matrix.ko.md) ([English](release-matrix.md))                                                                                                                                                                                            | 기여자 | 타깃별 릴리즈 검증 매트릭스 — 무엇을 어디서 검증하는지                                                                                                                                         |
| [게이트 지도](gate-map.ko.md) ([English](gate-map.md))                                                                                                                                                                                                            | 기여자 | 모든 게이트의 단일 지도 — 보호 불변식, 로컬 명령, CI 잡, required-check 여부                                                                                                                   |
| [API 서피스 게이트](../api-surface/README.md)                                                                                                                                                                                                                     | 기여자 | 스냅샷 비교 절차, `--update` 규칙, TS/Rust 경계 스코프                                                                                                                                         |
| [버전 정책](versioning-policy.ko.md)                                                                                                                                                                                                                              | 전체   | 표면별 호환성 보장, 폐기 절차, MSRV, 실험 표면                                                                                                                                                 |
| [안전 계약](safety-contract.ko.md) ([English](safety-contract.md))                                                                                                                                                                                                | 기여자 | 총괄 FFI 불변식, 항목별 계약(패닉 차단, 외래 예외 abort, 버퍼 소유, 페이로드 한도, 핫코어 포이즌, 에러 봉투, fail-closed 게이트) — 코드 근거 첨부                                              |
| [아키텍처 결정 기록](adr/)                                                                                                                                                                                                                                        | 기여자 | 계약이나 강제 방식을 바꾸는 번호 결정 기록 (ADR 0001: Track A 계약의 기계화, ADR 0002: UniFFI Kotlin/Swift 캐리어)                                                                             |
| [보안 정책](../.github/SECURITY.md)                                                                                                                                                                                                                               | 전체   | 취약점 신고 채널, 지원 버전, 스코프                                                                                                                                                            |
| [기여 가이드](../CONTRIBUTING.ko.md)                                                                                                                                                                                                                              | 기여자 | 개발 환경, 커밋 규칙, 디버깅, 릴리즈                                                                                                                                                           |
| [API 레퍼런스(생성)](#api-레퍼런스typedoc)                                                                                                                                                                                                                       | 전체   | 모든 `@unikit-bridge/*` 패키지의 TypeDoc HTML — `bun run docs:api` → `docs/api/` (gitignore 되는 로컬 빌드)                                                                                    |

## 예제 갤러리

실행 가능한 예제 12개가 [`examples/`](../examples/)에 있습니다 — 각자 README(en/ko)에
전제 조건과 실행 명령이 있습니다.

| 예제                                                                        | 무엇을 배우는지                                                                                       |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [`calculator`](../examples/calculator/)                                     | 기준선: 명령, 계약 프로브, stdio/FFI 바이너리, 정적 링크 scriptc 네이티브 실행 파일, 전체 생성 엔트리 |
| [`crud`](../examples/crud/)                                                 | 리소스 패턴: 하나의 스키마로 create/get/list/update/delete                                            |
| [`streaming`](../examples/streaming/)                                       | Rust → JS 이벤트: `.event::<T>()` + `Package::emit` + 호스트별 `subscribeEvent`                       |
| [`auth`](../examples/auth/)                                                 | deny-by-default capability 게이트(`require_capability` + 런타임 부여)                                 |
| [`tauri-calculator`](../examples/tauri-calculator/)                         | 실제 Tauri WebView 빌드 — IPC, 푸시 이벤트, 성능 영수증                                               |
| [`react-native-calculator`](../examples/react-native-calculator/)           | autolinked JSI 패키지의 Expo development build (iOS/Android)                                          |
| [`react-native-bare-calculator`](../examples/react-native-bare-calculator/) | Expo 없는 bare React Native — Expo 예제와 동일한 앱 코드                                              |
| [`calculator-napi`](../examples/calculator-napi/)                           | transport를 napi-rs로 교체(release transport 벤치마크의 소스)                                         |
| [`benchmark`](../examples/benchmark/)                                       | 페이로드 확장·처리량 측정 하니스                                                                      |
| [`reference-app`](../examples/reference-app/)                               | 실제 앱에서 `@unikit-bridge/react` 훅: `useCommand`/`useMutation`/`useEvent`                          |
| [`hot-core-probe`](../examples/hot-core-probe/)                             | 실험적 dylib 핫스왑 코어의 단독 검증기 — 호스트/iOS 시뮬레이터/Android 에뮬레이터                     |
| [`resident-tree`](../examples/resident-tree/)                               | 상주 패턴: 큰 구조는 Rust에 두고 호출마다 핸들 + 질의만 보낸다 — 상주 스토어, 세대 무효화 핸들        |

`examples/rn-wasm-spike/`는 실험적 wasm32-in-wasm3 스파이크입니다 — 증거와 범위 주의는
[호환성 매트릭스](compatibility-matrix.ko.md)에 있고 지원 경로가 아닙니다.

## 연구 배경

[docs/dev/research/](dev/research/)에는 초기 iOS PoC에서 나온 bridge/benchmark/transport 연구 문서가 있습니다. 현재 구현과 crate명이 다를 수 있지만, 설계 판단 근거로 보존합니다.

## 계획/계약/보고 기록

- [docs/specs/](specs/) — 기능별 설계 사양(spec)
- [docs/dev/plans/](dev/plans/) — 구현 계획 및 스파이크 기록 (역사 문서 포함)
- [docs/dev/prs/](dev/prs/) — 병합된 트랙의 PR 보고서
- [docs/adr/](adr/) — 계약·강제 변경의 번호 결정 기록(안전 계약 변경은 ADR 필요)
- [docs/verification/](verification/) — 호스트별 수동 검증 증거 기록
- [docs/benchmark-receipts/](benchmark-receipts/) — 벤치마크 실행 영수증(JSON + 노트)

`docs/api/`는 생성 TypeDoc HTML입니다 — 생성 방법은 [API 레퍼런스 절](#api-레퍼런스typedoc) 참고. 손글 문서가 아닌 로컬 빌드 산출물입니다.
