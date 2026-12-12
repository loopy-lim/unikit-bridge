[English](learn.md)

# 첫 Rust 명령 호출하기

TypeScript에서 보낸 문장을 Rust가 받아 그대로 돌려주는 `echo`를 실행해 봅니다. 그런 다음 Rust 쪽만 바꿔서, 화면에 보이는 결과가 어디서 오는지 확인합니다.

## 프로젝트 만들기

Rust 1.88 이상과 네이티브 링커, Bun 1.4 이상, Node.js 18 이상을 준비하세요. 이 예제는 Bun으로 프로젝트를 만들고 **Node 어댑터**로 Rust를 호출합니다. [다른 호스트를 사용한다면 설정 가이드부터 확인하세요.](README.ko.md#목적별-시작-경로)

```bash
bunx --bun @unikit-bridge/rustra@0.15.0 init my-project --setup
cd my-project
```

첫 명령이 의존성을 설치하고, 클라이언트를 생성하고, Rust를 빌드한 뒤 데모를 실행합니다. 로그에서 다음 한 줄을 찾으세요.

```text
hello from TypeScript
```

## 호출을 따라가기

`src/index.ts`에서 이 두 줄을 찾으세요. `echo`는 직접 작성한 TypeScript 함수가 아니라 Rust의 입력과 출력 타입을 바탕으로 생성한 함수입니다.

```ts
const result = await echo({ message: 'hello from TypeScript' });
console.log(result.message);
```

`src/lib.rs`의 `echo`가 `input.message`를 받아 `EchoOutput`에 담습니다. 생성된 클라이언트는 그 값을 다시 TypeScript 객체로 돌려줍니다. **계산은 Rust에서, 결과를 표시하는 일은 TypeScript에서** 맡습니다.

## 직접 바꿔 보기

`src/lib.rs`에서 기존 `echo`의 본문만 바꾸세요. 함수 위의 `#[unikit_bridge::command]`는 그대로 둡니다.

```rust
fn echo(input: EchoInput) -> Result<EchoOutput> {
    Ok(EchoOutput { message: format!("Rust: {}", input.message) })
}
```

```bash
bun run start
```

이제 `Rust: hello from TypeScript`가 출력됩니다. 입력과 출력의 모양은 그대로라서 TypeScript 코드는 고칠 필요가 없습니다.

**연습:** Rust는 그대로 두고 `src/index.ts`에서 보내는 문장만 `안녕`으로 바꾸세요. 다시 실행하면 무엇이 보일까요?

> 정답: `Rust: 안녕`. 접두사는 Rust가 붙입니다. 원래 문장이 보인다면 두 파일을 저장했는지, `my-project`에서 `bun run start`를 실행했는지 확인하세요.

## 막혔을 때

- 설치 전에 실패했다면 [설치 버전과 레지스트리](registry-onboarding.ko.md)를 확인하세요. 저장소에서 직접 실행하려면 [로컬 체험](getting-started.ko.md#저장소에서-바로-체험하기)을 이용하세요.
- 프로젝트가 만들어졌다면 그 폴더에서 `bun run doctor`로 누락된 도구를 확인하고 `bun run start`를 다시 실행하세요. 기존 작업을 덮어쓰는 `init --force`는 필요하지 않습니다.
- 필드 이름이나 타입을 바꿨다면 `bun run codegen`으로 클라이언트를 다시 생성하고 호출부를 수정하세요. `src/generated`를 직접 수정하면 다음 생성 때 사라집니다.

## 다음에 배울 내용

- [두 수를 더하는 명령 만들기](getting-started.ko.md#2-최소-예제-calculator): 입력과 결과가 다른 명령을 정의합니다.
- [일반 함수 등록하기](function-registration.ko.md): 이미 있는 Rust 함수를 연결합니다.
- [이벤트와 채널](events-and-channels.ko.md): 하나의 결과 대신 진행 상황을 여러 번 전달합니다.
