'use client';

import { useState } from 'react';
import {
  CirclePlay,
  MousePointerClick,
  CodeXml,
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
import { Benchmarks } from './benchmarks';
import type { BenchmarkSummary } from '../../app/benchmarks';
import { platforms } from './hosts';
import hljs from 'highlight.js/lib/core';
import rust from 'highlight.js/lib/languages/rust';
import typescript from 'highlight.js/lib/languages/typescript';
import { SiteBrand } from './brand';
import { FamilyHeader } from './family-header';
import { ThemeToggle } from './site-theme';
import { BridgeArt } from './bridge-art';
import './landing.css';
import './family.css';
import './playground.css';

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

function Code({ text, language = 'typescript' }: { text: string; language?: 'rust' | 'typescript' }) {
  const html = hljs.highlight(text, { language }).value;
  return (
    <pre className="site-mono">
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  );
}

function CopyButton({ text, label }: { text: string; label?: string }) {
  const [status, setStatus] = useState('');
  return (
    <button
      className="copy-code"
      aria-label={label ?? '명령어 복사'}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus('복사됨');
        } catch {
          setStatus('직접 선택해 복사하세요');
        }
      }}
    >
      <span role="status">{status || label}</span>
      {status === '복사됨' ? <Check /> : <Copy />}
    </button>
  );
}

export function LandingPage({ benchmarks }: { benchmarks: BenchmarkSummary }) {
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
      <FamilyHeader
        brand={<SiteBrand />}
        links={[
          { href: '#demo', label: '호출 미리보기' },
          { href: '#start', label: '시작하기' },
          { href: '#why', label: '동작 원리' },
          { href: '#benchmarks', label: '성능' },
          { href: '/docs', label: '문서' },
        ]}
        github={github}
      >
        <ThemeToggle />
      </FamilyHeader>
      <main id="main-content" tabIndex={-1}>
        <section className="family-hero">
          <div className="family-copy">
            <a href="https://unikit.ll3.kr/" className="family-source site-mono">
              <Terminal aria-hidden /> UniKit <span>Rust · TypeScript</span>
            </a>
            <h1>
              Rust 함수를<em>TypeScript에서.</em>
            </h1>
            <p>
              Rust 함수에 맞는 클라이언트를 생성하세요. 앱마다 타입과 호출 코드를 다시 쓸 필요가 없습니다.
            </p>
            <div className="family-actions">
              <a href="#start">
                시작하기 <ArrowRight aria-hidden />
              </a>
              <a href="#demo">
                <CirclePlay aria-hidden />
                호출 미리보기
              </a>
            </div>
          </div>
          <button
            type="button"
            className="family-art play-art"
            onClick={() => setA((value) => (value === 42 ? 17 : 42))}
            aria-label={`덧셈 예제 바꾸기: ${a} 더하기 ${b}는 ${a + b}`}
          >
            <BridgeArt a={a} b={b} />
            <span className="art-hint" aria-hidden><MousePointerClick />덧셈 예제 바꾸기</span>
          </button>
        </section>
        <section id="demo" className="family-demo">
          <div>
            <h2>여러 환경에서 같은 함수 호출하기</h2>
            <p>호스트와 숫자를 바꿔 호출 코드와 예상 결과를 확인하세요.</p>
            <div className="editor playground">
              <div className="host-switch" role="group" aria-label="TypeScript 실행 환경">
                {hosts.map((item) => (
                  <button key={item.entry} aria-pressed={item === host} onClick={() => setHost(item)}>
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
                <div className="play-source">
                  <div className="play-file site-mono">
                    <CodeXml size={18} aria-hidden /> lib.rs
                  </div>
                  <Code language="rust" text={rustCode} />
                </div>
                <span className="transfer">
                  <ArrowRight />
                </span>
                <div className="client-pane">
                  <div className="file site-mono">
                    <FileCode size={18} aria-hidden /> app.ts <span>{host.transport}</span>
                  </div>
                  <div key={host.entry} className="client">
                    <Code text={client} />
                  </div>
                </div>
              </div>
            </div>
            <div className="demo-actions">
              <a href="#start" className="play-next">{host.name} 시작하기 <ArrowRight aria-hidden /></a>
              <CopyButton key={client} text={client} label="호출 코드 복사" />
            </div>
          </div>
        </section>
        <section className="wrap block-row" id="start" tabIndex={-1} aria-labelledby="start-title">
          <div id="install">
            <h2 id="start-title">어디에서 호출할까요?</h2>
            <div className="tree" role="group" aria-label="설치할 플랫폼">
              <strong>Rust core</strong>
              <div>
                {hosts.map((item) => (
                  <button key={item.entry} aria-pressed={item === host} onClick={() => setHost(item)}>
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
            <a href="/docs/compatibility-contract">
              CI에서 스키마 호환성 검사하기 <ArrowRight />
            </a>
          </div>
          <div className="compare">
            <h3>직접 연결한 Tauri 호출</h3>
            <Code
              text={`type Output = { value: number };
const result = await invoke<Output>(
  'add_numbers', { input: { a: ${a}, b: ${b} } }
);`}
            />
            <h3>rustra로 생성한 클라이언트</h3>
            <Code text={`const result = await addNumbers({ a: ${a}, b: ${b} });`} />
          </div>
        </section>
        <Benchmarks data={benchmarks} />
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
