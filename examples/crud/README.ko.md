# CRUD 예제

unikit-bridge를 사용한 전체 CRUD(Create, Read, Update, Delete) 패턴 예제입니다.

## 명령어

| 명령어       | 입력                    | 출력          |
| ------------ | ----------------------- | ------------- |
| `createItem` | `{ name, value }`       | `{ item }`    |
| `getItem`    | `{ id }`                | `{ item }`    |
| `listItems`  | `{ minValue? }`         | `{ items }`   |
| `updateItem` | `{ id, name?, value? }` | `{ item }`    |
| `deleteItem` | `{ id }`                | `{ deleted }` |

## 여러 항목 읽기

`getItems({ ids })`는 한 번의 브리지 호출로 최대 128개 ID를 조회한다. 응답은 입력 순서이며 없는 ID는 `null`이다. 한 배치에서 복사하는 이름과 ID는 합계 1 MiB 이하로 제한한다. 값으로 필터링할 때 `listItems`는 정렬 인덱스를 사용한다. 항목 자체가 필요 없다면 `itemSummary({})`로 개수와 쓰기 시 갱신한 합계(`totalValue`, 십진 문자열)만 받는다.

`apps/node-app.ts`는 같은 턴의 읽기를 묶고 중복 요청을 합치는 `createItemReader`를 사용한다. 캐시에는 최대 256건을 두며 실패는 저장하지 않는다. `itemChanges({ since })`는 최근 128번의 변경에서 생성·수정·삭제된 ID만 반환한다. 읽기 일관성이 필요한 시점에 변경 ID를 무효화하고, `reset`이면 캐시 전체를 비운다. 갱신 직후의 쓰기까지 반영하는 트랜잭션 스냅샷은 아니다. 캐시와 커서는 **하나의 권한 문맥과 한 번의 Rust 프로세스 수명**에만 사용한다. 재시작·로그아웃·권한 변경 시 기존 reader를 폐기한다. 이 예제는 로컬 단일 사용자 프로세스이며 인증을 제공하는 HTTP 서버가 아니다.

## 빌드

```sh
cargo build -p unikit-crud-example
```

## TypeScript 코드 생성

```sh
bun run --cwd examples/crud codegen   # Rust 스키마 프로브 + TS 렌더링 + 호스트 엔트리 한 번에
# 또는 이 디렉터리에서: bun run codegen
```

`examples/crud/generated/`에 생성됨:

- `schema.json` — 모든 명령어의 JSON Schema (Rust 프로브가 발행)
- `types.ts` — TypeScript 타입 정의 (`rustra codegen` 이 렌더링)
- `commands.ts` — 타입 안전 명령어 헬퍼 함수
- `contract.ts` — 호환성 검사용 contract hash
- `node.ts` — 생성된 Node 호스트 엔트리(부트스트랩 + 엔진 셋업), `unikit.json` 의 `node` 키로 켠다

## 테스트

```sh
bunx tsc -p examples/crud/tsconfig.json
node --test dist-ts/examples/crud/ts/*.test.js
cargo test -p unikit-crud-example
bun run test:runtime:crud
node dist-ts/examples/crud/apps/read-bench.js   # 같은 128건, 순차 호출과 빈 캐시 배치 비교
```

## TypeScript에서 사용

`unikit.json` 의 `node` 호스트가 `node.ts` 를 생성한다. 이 엔트리가 엔진을
부트스트랩하고(strict 계약 검증, release/debug 바이너리 후보 해상) lazy 하게
설치하므로, 생성 명령은 엔진 파라미터 없이 입력 객체 하나만 받는다 —
calculator 예제와 동일한 형태다:

```ts
import { createItem, getItem, unikit } from './generated/node.js';

const { item } = await createItem({ name: 'Widget', value: 42 });
console.log(item.id, item.name, item.value);
console.log((await getItem({ id: item.id })).item);

unikit.dispose(); // 엔진 서브프로세스 정리
```

전제: `cargo build -p unikit-crud-example` — 엔트리는 `target/release/` 를 먼저,
그다음 `target/debug/` 를 찾는다.

이 예제의 `node.persistent: true` 설정은 명령마다 같은 Rust 프로세스를 사용한다.
따라서 `create → get → update → delete` 동안 메모리 스토어가 유지된다.
바이너리는 NDJSON `serve` 프로토콜을 구현한다. 서버 플래그가 다르면
`node.args`로 지정한다. 앱을 종료할 때 `unikit.dispose()`로 프로세스를 정리한다.
이 옵션이 없고 이벤트도 없는 스키마는 기존 원샷 `invoke` 프로토콜을 사용한다.

저장소 루트에서 `bun run test:runtime:crud`로 실제 생성 Node 소비자를 실행한다.
