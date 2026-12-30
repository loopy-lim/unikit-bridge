[English](learn.md)

# 첫 Rust 명령 호출하기

Rust로 두 수를 더하고 TypeScript에서 결과를 확인합니다. Rust 1.88 이상, 네이티브 링커, Bun 1.4 이상, Node.js 18 이상이 필요합니다. [다른 호스트 설정하기](README.ko.md#목적별-시작-경로)

## 프로젝트 만들기

이 체크아웃의 0.19 템플릿을 쓰려면 저장소 루트에서 `bun run try:node`를 실행하고 출력된 예제 폴더로 이동하세요. 레지스트리에서 설치하려면 다음 명령을 사용하세요.

```bash
bunx --bun @unikit-bridge/rustra@0.19.0 init my-project --setup
cd my-project
```

0.17 템플릿은 `hello from TypeScript`를 출력합니다. 그 버전에서 아래 실습을 하려면 `src/lib.rs`에 아래 Rust 함수를 추가하고 `src/index.ts`를 아래 TypeScript 코드로 바꾸세요. 새 템플릿은 두 파일을 준비하고 첫 호출 결과 `42`를 출력합니다.

## 호출을 따라가기

`src/commands.rs`의 `add`가 계산을 담당합니다.

```rust
#[unikit::export]
fn add(a: i32, b: i32) -> i32 {
    a.saturating_add(b)
}
```

`src/index.ts`에서 생성된 함수를 호출합니다.

```ts
import { add } from './generated/index.js';

console.log(await add(20, 22));
```

## 직접 바꿔 보기

`a.saturating_add(b)`를 `a.saturating_mul(b)`로 바꾸고 저장한 다음 실행하세요.

```bash
bun run start
```

이제 `440`이 출력됩니다. 인자와 반환 타입이 그대로라서 TypeScript를 고칠 필요가 없습니다. 반대로 `src/index.ts`만 바꿨다면 `bun run demo`로 확인할 수 있습니다. Rust를 계속 수정한다면 다른 터미널에서 `bun run dev`를 실행해 두세요.

**연습:** 곱셈으로 바꾼 Rust 코드는 그대로 두고 `src/index.ts`에서 `add(21, 22)`를 호출하세요. `bun run demo`를 실행하면 어떤 값이 나올까요?

> 정답: `462`입니다. `440`이 나온다면 TypeScript 파일을 저장했는지 확인하세요. `43`이 나온다면 아직 덧셈을 하는 바이너리입니다. `bun run start`로 Rust를 다시 빌드하세요.

## 막혔을 때

- 설치 전에 실패했다면 [설치 버전과 레지스트리](registry-onboarding.ko.md)를 확인하세요.
- 프로젝트가 있다면 `bun run doctor`로 진단하고 `bun run setup`으로 다시 준비하세요. 기존 파일을 덮어쓰는 `init --force`는 필요하지 않습니다.
- 타입을 바꿨다면 `bun run codegen`으로 클라이언트를 다시 만들고 호출부를 수정하세요. `src/generated` 안의 변경은 다음 생성 때 사라집니다.

## 다음에 배울 내용

- [구조체를 받는 명령](getting-started.ko.md#2-최소-예제-calculator)
- [일반 함수 등록하기](function-registration.ko.md)
- [이벤트와 채널](events-and-channels.ko.md)
