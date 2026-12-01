# rustra 소개 사이트 — rustra.ll3.kr

Next.js 정적 익스포트(`next build` → `out/`)를 Workers Static Assets로
직접 서빙한다. UI 킷은 npm 게시판의 `@unikit-bridge/ui`를 소비한다.

| 항목      | 위치                                                                              |
| --------- | --------------------------------------------------------------------------------- |
| 배포      | `.github/workflows/site.yml` → 워커 `rustra-site` + 커스텀 도메인 `rustra.ll3.kr` |
| 로컬      | `bun install && bun run dev`                                                      |
| 수동 배포 | `bun x wrangler@latest deploy` (CI와 동일 구성 — `wrangler.toml`)                 |

기존에는 unikit-ui `apps/rustra`에서 빌드·배포했으나 2026-11-14 이 저장소로
이전했다. 허브 alias `unikit.ll3.kr/rustra`가 이 사이트로 연결된다.

컴파일 실습은 `site/`에서 `rustup target add wasm32-unknown-unknown`, `bun run build`, `bun run preview:playground` 순서로 실행한 뒤 `http://localhost:5198/playground`에서 연다. 로컬 미리보기 서버는 연산자와 상수만 받아 Cargo로 빌드하며, 실행할 두 정수는 브라우저에 남는다. 정적 사이트에는 컴파일 서버가 없다. 두 수식의 WASM 검증은 `bun run test:playground`.
