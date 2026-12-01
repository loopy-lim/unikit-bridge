import { readFileSync } from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import { SiteNav } from '../../components/site/landing';
import { CodeSample } from '../../components/site/code-sample';
import { Playground } from '../../components/site/playground';

export const metadata = { title: 'rustra 플레이그라운드' };

export default function PlaygroundPage() {
  const source = readFileSync(path.join(process.cwd(), 'playground-core/src/lib.rs'), 'utf8');

  return (
    <div className="site-canvas">
      <SiteNav />
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
        <h1 className="site-display text-3xl font-extrabold tracking-tight sm:text-5xl">플레이그라운드</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">수식을 바꿔 브라우저에서 새 WASM 모듈을 만들어 보세요. 미리 빌드된 rustra 런타임이 그 수식을 실행합니다. 수식과 입력값은 서버로 보내지 않습니다.</p>
        <div className="mt-6">
          <Playground>
            <CodeSample title="02 · 미리 빌드한 rustra 런타임 · src/lib.rs" code={source.trimEnd()} language="rust" />
            <CodeSample title="03 · 브라우저에서 두 WASM 모듈 연결" code={`const { instance: formula } = await WebAssembly.instantiate(formulaBytes);\nconst runtime = await WebAssembly.instantiate(runtimeModule, { formula: formula.exports });\nconst run = runtime.exports.run_command as (left: number, right: number) => bigint;\nconst result = run(left, right);`} language="ts" />
          </Playground>
        </div>
        <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
          이 데모는 Rust 소스가 아니라 더하기·곱하기 수식만 컴파일합니다. Node·Bun·Tauri·React Native 연결은 <Link href="/#examples" className="site-focusable underline underline-offset-4">코드 예제</Link>에서 확인하세요.
        </p>
      </main>
    </div>
  );
}
