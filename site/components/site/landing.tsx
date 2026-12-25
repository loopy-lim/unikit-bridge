'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Terminal,
  Braces,
  FileCode,
  Equal,
  Plus,
  Workflow,
} from 'lucide-react';
import { Pipeline } from './pipeline';
import { platforms } from './hosts';
import hljs from 'highlight.js/lib/core';
import rust from 'highlight.js/lib/languages/rust';
import typescript from 'highlight.js/lib/languages/typescript';
import { SiteBrand } from './brand';
import { ThemeToggle } from './site-theme';
import './landing.css';

hljs.registerLanguage('rust', rust);
hljs.registerLanguage('typescript', typescript);

const github = 'https://github.com/loopy-lim/unikit-bridge';
const cli = 'bunx --bun @unikit-bridge/rustra@0.15.0';
const hosts = [
  {
    ...platforms.node,
    intro: '준비물: Rust · Bun · Node.js',
    command: `${cli} init my-core --host node --setup\ncd my-core\nbun run start`,
    next: '첫 실행은 echo 예제입니다. 계산기는 가이드에서 추가합니다.',
  },
  {
    ...platforms.bun,
    intro: '준비물: Rust · Bun',
    command: `${cli} init my-core --host bun --setup\ncd my-core\nbun run start`,
    next: '첫 호출을 확인한 뒤 Bun 예제로 계산기를 연결하세요.',
  },
  {
    ...platforms.tauri,
    intro: 'Tauri v2 앱에 Rust 코어를 준비하고 unikit.json에 "tauri": {}를 추가하세요.',
    command: `${cli} setup --config unikit.json`,
    next: '생성된 unikit_setup 모듈을 기존 builder에 등록한 뒤 평소처럼 Tauri 앱을 실행하세요.',
  },
  {
    ...platforms.native,
    intro:
      'JSI로 앱과 Rust 코어를 연결합니다. 기존 앱의 unikit.json에 Rust 코어와 "reactNative": {}를 설정한 뒤 앱 루트에서 실행하세요.',
    command: 'bun add @unikit-bridge/rustra@0.15.0\nbunx --bun rustra setup --config unikit.json',
    next: 'bun run unikit:ios 또는 bun run unikit:android로 네이티브 빌드를 준비한 뒤 앱을 다시 빌드하고 실행하세요.',
  },
];

const rustCode = `#[command]
pub fn add_numbers(
    input: AddNumbersInput,
) -> Result<AddNumbersOutput> {
    Ok(AddNumbersOutput {
        value: input.a + input.b,
    })
}`;

function Code({
  text,
  language = 'typescript',
}: {
  text: string;
  language?: 'rust' | 'typescript';
}) {
  const html = hljs.highlight(text, { language }).value;
  return (
    <pre className="site-mono">
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  );
}

function CopyButton({ text }: { text: string }) {
  const [status, setStatus] = useState('');
  return (
    <button
      className="copy-code"
      aria-label="명령어 복사"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus('복사됨');
        } catch {
          setStatus('직접 선택해 복사하세요');
        }
      }}
    >
      <span role="status">{status}</span>
      {status === '복사됨' ? <Check /> : <Copy />}
    </button>
  );
}

function Signal() {
  return (
    <svg className="signal" viewBox="0 0 500 360" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 29 }, (_, i) => (
        <path
          key={i}
          d={`M-10 ${30 + i * 9} C180 ${-100 + i * 16} 220 ${440 - i * 10} 500 ${235 + i * 3}`}
        />
      ))}
    </svg>
  );
}

export function LandingPage() {
  const [host, setHost] = useState(hosts[0]);
  const [a, setA] = useState(42);
  const [b, setB] = useState(58);
  const client = `import { addNumbers } from
  './generated/${host.entry}';

const { value } = await addNumbers({
  a: ${a}, b: ${b}
});

console.log(value); // ${a + b}`;

  return (
    <div className="landing">
      <header>
        <div className="wrap topbar">
          <SiteBrand />
          <nav aria-label="주요 메뉴">
            <a href="#why">동작 원리</a>
            <a href="#start">시작하기</a>
            <a href="/docs">문서</a>
            <a href={github}>
              GitHub <ArrowUpRight />
            </a>
            <ThemeToggle />
          </nav>
        </div>
      </header>
      <main>
        <section className="intro">
          <Signal />
          <Signal />
          <div className="wrap">
            <h1 lang="en">
              Write Rust once.
              <br />
              <em>Call it from TypeScript.</em>
            </h1>
            <p>rustra는 Rust 함수에서 타입 안전한 TypeScript 클라이언트를 생성합니다.</p>
            <div className="actions">
              <a className="primary" href="#start">
                시작하기 <ArrowDown />
              </a>
              <a href="/docs">
                호출 실습 <ArrowRight />
              </a>
            </div>
            <div className="editor">
              <div className="host-switch" role="group" aria-label="TypeScript 실행 환경">
                {hosts.map((item) => (
                  <button
                    key={item.entry}
                    aria-pressed={item === host}
                    onClick={() => setHost(item)}
                  >
                    <item.icon aria-hidden size={16} />
                    {item.name}
                  </button>
                ))}
              </div>
              <div className="calc-preview">
                <span>덧셈 미리보기</span>
                <label>
                  a{' '}
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={a}
                    onChange={(e) => setA(e.target.valueAsNumber)}
                  />
                  {a}
                </label>
                <Plus size={16} aria-hidden />
                <label>
                  b{' '}
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={b}
                    onChange={(e) => setB(e.target.valueAsNumber)}
                  />
                  {b}
                </label>
                <Equal size={16} aria-hidden />
                <output aria-label="예상 반환값">{a + b}</output>
              </div>
              <div className="panes">
                <div>
                  <div className="file">
                    <b>Rs</b> lib.rs
                  </div>
                  <Code language="rust" text={rustCode} />
                </div>
                <span className="transfer">
                  <ArrowRight />
                </span>
                <div>
                  <div className="file">
                    <b>TS</b> app.ts <span>{host.transport}</span>
                  </div>
                  <div key={host.entry} className="client">
                    <Code text={client} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
        <section className="wrap block-row" id="why">
          <div>
            <h2>타입을 두 번 쓰지 마세요.</h2>
            <Pipeline
              label="타입 생성 과정"
              stages={[
                { icon: Braces, label: 'Rust' },
                { icon: Workflow, label: 'rustra codegen' },
                { icon: FileCode, label: 'TypeScript' },
              ]}
            />
            <a href="/docs/architecture">
              코드 생성과 명령 실행 비교하기 <ArrowRight />
            </a>
          </div>
          <div className="compare">
            <h3>직접 연결한 Tauri 호출</h3>
            <Code
              text={`type Output = { value: number };
const result = await invoke<Output>(
  'add_numbers', { input: { a: 42, b: 58 } }
);`}
            />
            <h3>Rustra로 생성한 클라이언트</h3>
            <Code text="const result = await addNumbers({ a: 42, b: 58 });" />
          </div>
        </section>
        <section className="evidence">
          <div className="wrap block-row">
            <div>
              <h2>같은 요청, 다른 크기</h2>
              <p>덧셈 요청을 JSON과 바이너리 포맷인 Frame으로 비교했습니다.</p>
              <a href="/docs/benchmarks">
                측정 조건과 벤치마크 <ArrowRight />
              </a>
              <a href="/docs/compatibility-contract">
                CI에서 스키마 호환성 검사하기 <ArrowRight />
              </a>
            </div>
            <div>
              <figure>
                <figcaption>계산기 요청 크기 · 2026-08-22 측정</figcaption>
                <div>
                  JSON <i />
                  47 B
                </div>
                <div>
                  Frame <i />4 B
                </div>
              </figure>
              <small>
                이전 버전의 요청 바이트 수입니다. 현재 버전의 속도나 왕복 시간을 나타내지 않습니다.
              </small>
            </div>
          </div>
        </section>
        <section className="wrap block-row" id="start">
          <div id="install">
            <h2>어디에서 호출할까요?</h2>
            <div className="tree" role="group" aria-label="설치할 플랫폼">
              <strong>Rust core</strong>
              <div>
                {hosts.map((item) => (
                  <button
                    key={item.entry}
                    aria-pressed={item === host}
                    onClick={() => setHost(item)}
                  >
                    <item.icon aria-hidden size={16} />
                    {item.name}
                    <span>{item.transport}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="setup" key={host.entry}>
            <h3>{host.name} 시작하기</h3>
            <p>{host.intro}</p>
            <div className="shell">
              <div>
                <Terminal /> Terminal <CopyButton text={host.command} />
              </div>
              <pre className="site-mono">{host.command}</pre>
            </div>
            <p>{host.next}</p>
            <a href={`/docs/${host.guide}`}>
              {host.name} 설정 가이드 <ArrowRight />
            </a>
          </div>
        </section>
      </main>
      <footer>
        <div className="wrap topbar">
          <SiteBrand />
          <a href={github}>
            GitHub <ArrowUpRight />
          </a>
        </div>
      </footer>
    </div>
  );
}
