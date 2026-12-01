import { ArrowUpRight } from 'lucide-react';
import { CodeSample } from './code-sample';

export const ECHO_FUNCTION = `#[unikit_bridge::command]
fn echo(input: EchoInput) -> Result<EchoOutput> {
    Ok(EchoOutput { message: input.message })
}`;

const rustSource = `use unikit_bridge::prelude::*;

#[derive(Debug, serde::Serialize, serde::Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct EchoInput {
    pub message: String,
}

#[derive(Debug, serde::Serialize, serde::Deserialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct EchoOutput {
    pub message: String,
}

${ECHO_FUNCTION}

pub fn package() -> Package {
    Package::builder("app.demo").command_fn(echo).build()
}`;

const clientSource = `import { echo, unikit } from './generated/node.js';

try {
  const result = await echo({ message: 'hello from TypeScript' });
  console.log(result.message);
} finally {
  unikit.dispose();
}`;

const fullExamples = [
  { name: 'Node · 계산기', description: '생성된 타입으로 Rust 함수 여러 개 호출', path: 'calculator' },
  { name: 'Tauri · 데스크톱 계산기', description: 'WebView에서 Tauri IPC로 코어 호출', path: 'tauri-calculator' },
  { name: 'React Native · 모바일 계산기', description: 'iOS·Android에서 Rust 코어 연결', path: 'react-native-calculator' },
];

export function ExamplesSection({ repoUrl }: { repoUrl: string }) {
  return (
    <section id="examples" className="scroll-mt-12 border-b border-border/60 py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="site-display text-2xl font-semibold tracking-tight sm:text-3xl">코드 예제</h2>
        <p className="mt-2 text-sm text-muted-foreground">빠른 시작에서 생성되는 Node 예제입니다. Rust에 등록한 함수가 TypeScript에서 호출됩니다.</p>
        <div className="mt-5 grid min-w-0 items-start gap-4 lg:grid-cols-2">
          <CodeSample title="01 · Rust 함수 등록 · src/lib.rs" code={rustSource} language="rust" />
          <div className="grid min-w-0 gap-4">
            <CodeSample title="02 · TypeScript 호출 · src/index.ts" code={clientSource} language="ts" />
            <CodeSample title="03 · 실행 결과" code="hello from TypeScript" />
          </div>
        </div>
        <h3 className="mt-8 text-sm font-semibold">실제 앱 예제</h3>
        <ul className="mt-2 divide-y divide-border border-y border-border">
          {fullExamples.map(example => (
            <li key={example.path}>
              <a className="site-focusable flex min-h-12 items-center justify-between gap-3 px-1 py-2.5 hover:bg-muted/50" href={`${repoUrl}/tree/main/examples/${example.path}`}>
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="text-sm font-medium">{example.name}</span>
                  <span className="text-xs text-muted-foreground">{example.description}</span>
                </span>
                <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
