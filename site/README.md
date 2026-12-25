# rustra 소개 사이트 — rustra.ll3.kr

Next.js 정적 익스포트(`next build` → `out/`)를 Workers Static Assets로
직접 서빙한다. UI 킷은 npm 게시판의 `@unikit-bridge/ui`를 소비한다.

| 항목    | 위치 |
| ------- | ---- |
| 배포    | `.github/workflows/site.yml` → 워커 `rustra-site` + 커스텀 도메인 `rustra.ll3.kr` |
| 로컬    | `bun install && bun run dev` |
| 수동 배포 | `bun x wrangler@latest deploy` (CI와 동일 구성 — `wrangler.toml`) |

## 문서 사이트

`site/`에서 `bun run dev`를 실행한 뒤 `/docs`(한국어) 또는 `/docs/en`(영어)을 연다.
원문은 저장소의 `docs/`에 있는 Markdown이다. 공개 문서를 추가할 때는 `이름.md`와
`이름.ko.md`를 함께 만들고 `app/docs/content.ts`의 해당 그룹에 확장자 없는 경로를 넣는다.
페이지 순서가 이전·다음 링크를 결정한다. 검색은 제목과 2·3단계 소제목을 우선하고 본문과 표에서도 일치하는 구절을 찾는다.
`bun run build`가 정적 페이지와 검색 색인을 함께 생성한다.

기존에는 unikit-ui `apps/rustra`에서 빌드·배포했으나 2026-11-14 이 저장소로
이전했다. 허브 alias `unikit.ll3.kr/rustra`가 이 사이트로 연결된다.
