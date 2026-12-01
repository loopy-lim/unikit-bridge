import { readFileSync } from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import { SiteNav } from '../../components/site/landing';
import { CodeSample } from '../../components/site/code-sample';
import { Playground } from '../../components/site/playground';

export const metadata = { title: 'rustra 플레이그라운드' };

export default function PlaygroundPage() {
  const source = readFileSync(path.join(process.cwd(), 'playground-core/src/lib.rs'), 'utf8');
  const buildSource = readFileSync(path.join(process.cwd(), 'playground-core/build.rs'), 'utf8');

  return (
    <div className="site-canvas">
      <SiteNav />
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
        <h1 className="site-display text-3xl font-extrabold tracking-tight sm:text-5xl">플레이그라운드</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">수식을 바꿔 Rust를 빌드해 보세요. 미리보기의 로컬 Cargo가 컴파일하고, 내려받은 WASM은 브라우저에서 실행합니다. 실행에 넣는 두 숫자는 컴파일러로 보내지 않습니다.</p>
        <div className="mt-6">
          <Playground>
            <CodeSample title="01 · 수식 생성 · playground-core/build.rs" code={buildSource.trimEnd()} language="rust" />
            <CodeSample title="02 · 명령 등록과 WASM 진입점 · playground-core/src/lib.rs" code={source.trimEnd()} language="rust" />
            <CodeSample title="03 · 브라우저에서 호출" code={`const { instance } = await WebAssembly.instantiate(wasmBytes);\nconst run = instance.exports.run_command as (left: number, right: number) => bigint;\nconst result = run(left, right);`} language="ts" />
          </Playground>
        </div>
        <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
          이 데모는 수식만 바꿀 수 있으며 임의 Rust 코드를 받지 않습니다. Node·Bun·Tauri·React Native 연결은 <Link href="/#examples" className="site-focusable underline underline-offset-4">코드 예제</Link>에서 확인하세요.
        </p>
      </main>
    </div>
  );
}
