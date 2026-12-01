import { readFileSync } from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import { SiteNav } from '../../components/site/landing';
import { CodeSample } from '../../components/site/code-sample';
import { Playground } from '../../components/site/playground';
import '../../components/site/playground.css';

export const metadata = { title: 'rustra 플레이그라운드' };

export default function PlaygroundPage() {
  const source = readFileSync(path.join(process.cwd(), 'playground-core/src/lib.rs'), 'utf8');

  return (
    <div className="playground-page">
      <SiteNav />
      <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">수식을 WASM으로</h1>
        <p className="mt-2 max-w-[60ch] text-sm leading-relaxed break-keep text-muted-foreground sm:text-base">브라우저에서 수식을 WebAssembly(WASM)로 컴파일하고, rustra로 실행해 보세요.</p>
        <div className="mt-5 sm:mt-6">
          <Playground>
            <CodeSample title="02 · 미리 빌드한 rustra 런타임 · src/lib.rs" code={source.trimEnd()} language="rust" />
            <CodeSample title="03 · 브라우저에서 두 WASM 모듈 연결" code={`const { instance: formula } = await WebAssembly.instantiate(formulaBytes);\nconst runtime = await WebAssembly.instantiate(runtimeModule, { formula: formula.exports });\nconst run = runtime.exports.run_command as (left: number, right: number) => bigint;\nconst result = run(left, right);`} language="ts" />
          </Playground>
        </div>
        <p className="mt-5 text-xs leading-relaxed break-keep text-muted-foreground">
          수식과 입력값은 서버로 보내지 않습니다. Rust 소스 전체가 아닌 예제 수식만 컴파일합니다. 앱에서 Rust를 호출하는 방법은 <Link href="/#examples" className="site-focusable underline underline-offset-4">코드 예제</Link>에서 확인하세요.
        </p>
      </main>
    </div>
  );
}
