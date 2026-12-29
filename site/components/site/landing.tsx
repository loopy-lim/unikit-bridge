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
  BookOpen,
  Cable,
  Wrench,
  Layers,
  Globe,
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
const unikitHub = 'https://unikit.ll3.kr/';
const unikitEngine = 'https://unikit.ll3.kr/engine';
const unikitEngineDocs = 'https://unikit.ll3.kr/docs?topic=engine';
const cli = 'bunx --bun @unikit-bridge/rustra@0.17.0';
const quickInit = `${cli} init my-core --setup`;

const hosts = [
  {
    ...platforms.node,
    introKo: '준비물: Rust 1.88+ · Bun 1.4+ · Node.js 18+',
    introEn: 'Requires: Rust 1.88+ · Bun 1.4+ · Node.js 18+',
    command: `${cli} init my-core --host node --setup\ncd my-core\nbun run start`,
    nextKo: '첫 실행은 echo 예제입니다. 계산기 예제는 시작하기 가이드에서 이어서 추가합니다.',
    nextEn: 'The scaffold runs echo first. Continue to the calculator walkthrough in Getting Started.',
  },
  {
    ...platforms.bun,
    introKo: '준비물: Rust 1.88+ · Bun 1.4+ (네이티브 FFI 직접 호출)',
    introEn: 'Requires: Rust 1.88+ · Bun 1.4+ (direct native FFI)',
    command: `${cli} init my-core --host bun --setup\ncd my-core\nbun run start`,
    nextKo: '첫 호출을 확인한 뒤 전송 방식 가이드에서 FFI와 napi-rs 옵션을 비교하세요.',
    nextEn: 'Verify the first call, then compare FFI and napi-rs options in the Transport Guide.',
  },
  {
    ...platforms.tauri,
    introKo: '기존 Tauri v2 앱에 Rust 코어를 두고 unikit.json에 "tauri": {}를 추가하세요.',
    introEn: 'Add a Rust core to an existing Tauri v2 app and set "tauri": {} in unikit.json.',
    command: `${cli} setup --config unikit.json`,
    nextKo: '생성된 unikit_setup 모듈을 기존 builder에 등록한 뒤 평소처럼 Tauri 앱을 실행하세요.',
    nextEn: 'Register the generated unikit_setup module on your builder and run Tauri as usual.',
  },
  {
    ...platforms.native,
    introKo:
      'iOS·Android React Native 앱과 Rust 코어를 JSI로 연결합니다. 기존 앱의 unikit.json에 "reactNative": {}를 설정하세요.',
    introEn:
      'Connects iOS/Android React Native apps to a Rust core via JSI. Set "reactNative": {} in unikit.json.',
    command: 'bun add @unikit-bridge/rustra@0.17.0\nbunx --bun rustra setup --config unikit.json',
    nextKo: 'bun run unikit:ios 또는 bun run unikit:android로 네이티브 빌드를 준비한 뒤 앱을 다시 빌드하세요.',
    nextEn: 'Prepare native artifacts with bun run unikit:ios or bun run unikit:android, then rebuild.',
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

type HeroPatternId = 'command' | 'function' | 'event';

const heroPatterns: {
  id: HeroPatternId;
  labelKo: string;
  labelEn: string;
  rustFile: string;
  rust: string;
  ts: (entry: string) => string;
  output: string;
  doc: string;
  docLabelKo: string;
  docLabelEn: string;
}[] = [
  {
    id: 'command',
    labelKo: '명령',
    labelEn: 'Command',
    rustFile: 'src/lib.rs',
    rust: `#[command]
pub fn add_numbers(
    input: AddInput,
) -> Result<AddOutput> {
    Ok(AddOutput { value: input.a + input.b })
}`,
    ts: (entry) => `import { addNumbers } from
  './generated/${entry}';

const { value } = await addNumbers({
  a: 42, b: 58,
});`,
    output: 'value === 100',
    doc: 'rust-api-guide',
    docLabelKo: 'Rust API 가이드',
    docLabelEn: 'Rust API guide',
  },
  {
    id: 'function',
    labelKo: '일반 함수',
    labelEn: 'Plain fn',
    rustFile: 'src/lib.rs',
    rust: `pub fn add(a: i64, b: i64) -> i64 { a + b }

Package::builder("app.math")
    .function("add", add)
    .done()`,
    ts: (entry) => `import { add } from './generated/${entry}';

const sum = await add(20, 22);`,
    output: 'sum === 42',
    doc: 'function-registration',
    docLabelKo: '일반 함수 등록',
    docLabelEn: 'Function registration',
  },
  {
    id: 'event',
    labelKo: '이벤트',
    labelEn: 'Event',
    rustFile: 'src/lib.rs',
    rust: `Package::builder("app.sync")
    .event::<Progress>("sync.progress")
    .done()`,
    ts: (entry) => `import { subscribeEvent } from './generated/${entry}';

const stop = subscribeEvent('sync.progress', (ev) => {
  console.log(ev.percent);
});`,
    output: 'percent: 25 → 100',
    doc: 'events-and-channels',
    docLabelKo: '이벤트와 채널',
    docLabelEn: 'Events & channels',
  },
];

function Code({ text, language = 'typescript' }: { text: string; language?: 'rust' | 'typescript' }) {
  const html = hljs.highlight(text, { language }).value;
  return (
    <pre className="site-mono">
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  );
}

function CopyButton({ text, label, ko = true }: { text: string; label?: string; ko?: boolean }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const textLabel =
    status === 'copied'
      ? ko
        ? '복사됨'
        : 'Copied'
      : status === 'error'
        ? ko
          ? '직접 복사하세요'
          : 'Select to copy'
        : label;
  return (
    <button
      type="button"
      className="copy-code"
      aria-label={label ?? (ko ? '명령어 복사' : 'Copy command')}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus('copied');
        } catch {
          setStatus('error');
        }
        setTimeout(() => setStatus('idle'), 1800);
      }}
    >
      {textLabel && <span role="status">{textLabel}</span>}
      {status === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
    </button>
  );
}

export function LandingPage({ benchmarks }: { benchmarks: BenchmarkSummary }) {
  const [ko, setKo] = useState(true);
  const [host, setHost] = useState(hosts[0]);
  const [patternId, setPatternId] = useState<HeroPatternId>('command');
  const [a, setA] = useState(42);
  const [b, setB] = useState(58);

  const docHref = (path: string) => {
    const prefix = ko ? '/docs' : '/docs/en';
    return path === 'learn' ? prefix : `${prefix}/${path}`;
  };

  const pattern = heroPatterns.find((item) => item.id === patternId) ?? heroPatterns[0];

  const client = `import { addNumbers } from
  './generated/${host.entry}';

const { value } = await addNumbers({
  a: ${a}, b: ${b}
});

console.log(value); // ${a + b}`;

  const taskCards = [
    {
      icon: BookOpen,
      tag: ko ? '첫 실행' : 'First run',
      title: ko ? '5분 안에 첫 Rust 명령 호출하기' : 'Call your first Rust command',
      desc: ko
        ? 'echo 프로젝트를 만들고 Rust 응답을 수정해 TypeScript 호출 결과가 바뀌는 흐름을 확인합니다.'
        : 'Scaffold an echo project, edit Rust, and see the TypeScript output update without rewriting types.',
      primary: { label: ko ? '실습 시작' : 'Start walkthrough', href: docHref('learn') },
      links: [
        { label: ko ? '10분 요약' : '10-minute summary', href: docHref('getting-started') },
        { label: ko ? '아키텍처' : 'Architecture', href: docHref('architecture') },
      ],
    },
    {
      icon: Cable,
      tag: ko ? '호스트 연결' : 'Connect a host',
      title: ko ? '기존 앱에 Rust 코어 붙이기' : 'Attach Rust to an existing app',
      desc: ko
        ? 'Node.js·Bun·Tauri v2·React Native(iOS/Android)와 Kotlin/Swift UniFFI까지 어댑터별 설정을 안내합니다.'
        : 'Host-specific setup for Node.js, Bun, Tauri v2, React Native (iOS/Android), and UniFFI.',
      primary: {
        label: ko ? '전송 방식 선택' : 'Transport guide',
        href: docHref('extending/transport-guide'),
      },
      links: [
        { label: 'Tauri', href: docHref('extending/tauri-setup') },
        { label: 'React Native', href: docHref('extending/react-native-setup') },
        { label: 'UniFFI', href: docHref('extending/uniffi-bindings') },
      ],
    },
    {
      icon: Layers,
      tag: ko ? 'API 설계' : 'Authoring APIs',
      title: ko ? '명령, 일반 함수, 이벤트와 채널' : 'Commands, plain functions, events',
      desc: ko
        ? '매크로 명령과 무매크로 함수 등록, 진행률 채널, 동기 바인딩, 복합 타입 코덱을 다룹니다.'
        : 'Cover macro commands, zero-macro function registration, channels, sync bindings, and complex codecs.',
      primary: { label: ko ? 'Rust API 가이드' : 'Rust API guide', href: docHref('rust-api-guide') },
      links: [
        { label: ko ? '일반 함수 등록' : 'Plain functions', href: docHref('function-registration') },
        { label: ko ? '이벤트와 채널' : 'Events & channels', href: docHref('events-and-channels') },
      ],
    },
    {
      icon: Wrench,
      tag: ko ? '운영·문제 해결' : 'Operate & debug',
      title: ko ? '오류 코드, 스키마 변경, CI 게이트' : 'Error codes, schema diff, CI gates',
      desc: ko
        ? 'rustra doctor 점검, 분류된 오류 코드 조회, rustra diff 호환성 검사와 안전 계약을 확인합니다.'
        : 'Use rustra doctor, inspect classified error codes, check schema diffs, and review FFI safety.',
      primary: {
        label: ko ? '개발 허들 가이드' : 'Development hurdles',
        href: docHref('development-hurdles'),
      },
      links: [
        { label: ko ? '오류 코드' : 'Error codes', href: docHref('error-codes') },
        { label: ko ? '계약 마이그레이션' : 'Migrations', href: docHref('migration-guide') },
      ],
    },
  ];

  const langButton = (
    <button
      type="button"
      className="lang-toggle site-mono"
      onClick={() => setKo((prev) => !prev)}
      aria-label={ko ? 'Switch landing page to English' : '랜딩 페이지를 한국어로 전환'}
    >
      <Globe size={15} aria-hidden />
      {ko ? 'EN' : '한국어'}
    </button>
  );

  return (
    <div className="landing" lang={ko ? 'ko' : 'en'}>
      <FamilyHeader
        brand={<SiteBrand />}
        links={[
          { href: '#demo', label: ko ? '호출 미리보기' : 'Playground' },
          { href: '#start', label: ko ? '시작하기' : 'Quickstart' },
          { href: '#why', label: ko ? '동작 원리' : 'How it works' },
          { href: '#benchmarks', label: ko ? '성능' : 'Benchmarks' },
          { href: '#tasks', label: ko ? '작업별 문서' : 'Guides' },
          { href: docHref('learn'), label: ko ? '문서' : 'Docs' },
        ]}
        github={github}
        labels={
          ko
            ? { mainLabel: '주요 메뉴', menu: '모바일 메뉴', skip: '본문 바로 가기' }
            : { mainLabel: 'Primary navigation', menu: 'Mobile menu', skip: 'Skip to content' }
        }
        mobileTools={
          <div className="mobile-menu-tools">
            <a href={unikitHub}>UniKit Hub</a>
            <a href={unikitEngine}>UniKit Engine</a>
          </div>
        }
      >
        {langButton}
        <ThemeToggle ko={ko} />
      </FamilyHeader>

      <main id="main-content" tabIndex={-1}>
        <section className="hero-band">
          <div className="family-hero hero-workbench-grid">
            <div className="family-copy">
              <div className="hero-eyebrow site-mono">
                <a href={unikitHub} className="family-source">
                  <Terminal aria-hidden size={15} /> UniKit
                </a>
                <span className="eyebrow-sep" aria-hidden />
                <span>Rust ↔ TypeScript</span>
                <span className="eyebrow-sep" aria-hidden />
                <span>v0.17.0</span>
              </div>
              <h1>
                {ko ? (
                  <>
                    Rust 함수를<em>TypeScript에서.</em>
                  </>
                ) : (
                  <>
                    Call Rust from<em>TypeScript.</em>
                  </>
                )}
              </h1>
              <p>
                {ko
                  ? 'Rust 패키지를 한 번 정의하면 Node.js, Bun, Tauri, React Native(iOS·Android)용 타입 안전 클라이언트를 생성합니다.'
                  : 'Define one Rust package and generate host-neutral, type-safe TypeScript clients for Node.js, Bun, Tauri, and React Native (iOS & Android).'}
              </p>
              <div className="family-actions">
                <a href="#start">
                  {ko ? '시작하기' : 'Get started'} <ArrowRight aria-hidden />
                </a>
                <a href={docHref('README')}>
                  <BookOpen aria-hidden />
                  {ko ? '작업별 문서' : 'Browse docs'}
                </a>
                <a href="#demo" className="action-quiet">
                  <CirclePlay aria-hidden />
                  {ko ? '호출 미리보기' : 'Playground'}
                </a>
              </div>
              <div className="hero-install site-mono" aria-label={ko ? '빠른 시작 명령' : 'Quickstart command'}>
                <span className="hero-prompt" aria-hidden>
                  $
                </span>
                <code>{quickInit}</code>
                <CopyButton text={quickInit} ko={ko} />
              </div>
            </div>

            <div className="hero-example playground" aria-label={ko ? '실사용 코드 예제' : 'Real usage example'}>
              <div className="hero-example-head">
                <div className="pattern-tabs" role="group" aria-label={ko ? '사용 패턴 선택' : 'Usage pattern'}>
                  {heroPatterns.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={item.id === pattern.id}
                      onClick={() => setPatternId(item.id)}
                    >
                      {ko ? item.labelKo : item.labelEn}
                    </button>
                  ))}
                </div>
                <div className="hero-host-pills" role="group" aria-label={ko ? '대상 호스트' : 'Target host'}>
                  {hosts.map((item) => (
                    <button
                      key={item.entry}
                      type="button"
                      aria-pressed={item === host}
                      onClick={() => setHost(item)}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="hero-pane play-source">
                <div className="play-file site-mono">
                  <CodeXml size={16} aria-hidden /> {pattern.rustFile}
                  <span className="hero-pane-tag">Rust</span>
                </div>
                <Code language="rust" text={pattern.rust} />
              </div>

              <div className="hero-pane hero-ts-pane">
                <div className="file site-mono">
                  <FileCode size={16} aria-hidden /> app.ts
                  <span>
                    {host.name} · {host.transport}
                  </span>
                </div>
                <div key={`${pattern.id}-${host.entry}`} className="client">
                  <Code text={pattern.ts(host.entry)} />
                </div>
              </div>

              <div className="hero-example-foot site-mono">
                <span className="hero-result-badge">{pattern.output}</span>
                <div className="hero-example-links">
                  <CopyButton
                    key={`${pattern.id}-${host.entry}`}
                    text={pattern.ts(host.entry)}
                    label={ko ? '복사' : 'Copy'}
                    ko={ko}
                  />
                  <a href={docHref(pattern.doc)} className="hero-doc-link">
                    {ko ? pattern.docLabelKo : pattern.docLabelEn} <ArrowRight aria-hidden />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="demo" className="family-demo">
          <div>
            <div className="demo-intro">
              <div>
                <span className="section-kicker site-mono">
                  {ko ? '01 · 인터랙티브 호출 미리보기' : '01 · INTERACTIVE PLAYGROUND'}
                </span>
                <h2>
                  {ko ? '여러 환경에서 같은 함수 호출하기' : 'Call the same function across hosts'}
                </h2>
                <p>
                  {ko
                    ? '호스트와 숫자를 바꿔 생성되는 TypeScript 호출 코드와 예상 반환값을 바로 확인하세요. 오른쪽 도식을 눌러 예제를 전환할 수도 있습니다.'
                    : 'Switch hosts and adjust the numbers to inspect the generated TypeScript import, transport, and return value. Click the diagram to toggle values.'}
                </p>
              </div>
              <button
                type="button"
                className="demo-art play-art"
                onClick={() => setA((value) => (value === 42 ? 17 : 42))}
                aria-label={
                  ko
                    ? `덧셈 예제 바꾸기: ${a} 더하기 ${b}는 ${a + b}`
                    : `Toggle addition example: ${a} plus ${b} equals ${a + b}`
                }
              >
                <BridgeArt a={a} b={b} />
                <span className="art-hint" aria-hidden>
                  <MousePointerClick />
                  {ko ? '클릭해 입력값 바꾸기' : 'Click to toggle input'}
                </span>
              </button>
            </div>

            <div className="editor playground">
              <div
                className="host-switch"
                role="group"
                aria-label={ko ? 'TypeScript 실행 환경' : 'TypeScript runtime host'}
              >
                {hosts.map((item) => (
                  <button
                    key={item.entry}
                    type="button"
                    aria-pressed={item === host}
                    onClick={() => setHost(item)}
                  >
                    <item.icon aria-hidden size={16} />
                    {item.name}
                  </button>
                ))}
              </div>
              <div className="calc-preview">
                <span>{ko ? '덧셈 미리보기' : 'Live inputs'}</span>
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
                <output aria-label={ko ? '예상 반환값' : 'Expected output'}>{a + b}</output>
              </div>
              <div className="panes">
                <div className="play-source">
                  <div className="play-file site-mono">
                    <CodeXml size={18} aria-hidden /> lib.rs
                  </div>
                  <Code language="rust" text={rustCode} />
                </div>
                <span className="transfer" aria-hidden>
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
              <a href="#start" className="play-next">
                {ko ? `${host.name} 시작하기` : `Set up ${host.name}`} <ArrowRight aria-hidden />
              </a>
              <a href={docHref(host.guide)} className="play-secondary">
                {ko ? `${host.name} 설정 문서` : `${host.name} setup docs`} <ArrowRight aria-hidden />
              </a>
              <CopyButton
                key={client}
                text={client}
                label={ko ? '호출 코드 복사' : 'Copy call snippet'}
                ko={ko}
              />
            </div>
          </div>
        </section>

        <section className="section-ruled" id="start" tabIndex={-1} aria-labelledby="start-title">
          <div className="wrap block-row">
            <div id="install">
              <span className="section-kicker site-mono">
                {ko ? '02 · 호스트별 시작' : '02 · CHOOSE YOUR HOST'}
              </span>
              <h2 id="start-title">{ko ? '어디에서 호출할까요?' : 'Where will you call Rust?'}</h2>
              <div
                className="tree"
                role="group"
                aria-label={ko ? '설치할 플랫폼' : 'Target platform'}
              >
                <strong>Rust core</strong>
                <div>
                  {hosts.map((item) => (
                    <button
                      key={item.entry}
                      type="button"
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
              <h3>{ko ? `${host.name} 시작하기` : `Start with ${host.name}`}</h3>
              <p>{ko ? host.introKo : host.introEn}</p>
              <div className="shell">
                <div>
                  <Terminal /> Terminal <CopyButton text={host.command} ko={ko} />
                </div>
                <pre className="site-mono">{host.command}</pre>
              </div>
              <p>{ko ? host.nextKo : host.nextEn}</p>
              <a href={docHref(host.guide)}>
                {ko ? `${host.name} 설정 가이드` : `${host.name} setup guide`} <ArrowRight />
              </a>
            </div>
          </div>
        </section>

        <section className="section-ruled" id="why">
          <div className="wrap block-row">
            <div>
              <span className="section-kicker site-mono">
                {ko ? '03 · 코드 생성과 계약' : '03 · CODEGEN & CONTRACT'}
              </span>
              <h2>{ko ? '타입을 두 번 쓰지 마세요.' : 'Never write the types twice.'}</h2>
              <Pipeline
                label={ko ? '타입 생성 과정' : 'Code generation pipeline'}
                stages={[
                  { icon: Braces, label: 'Rust' },
                  { icon: Workflow, label: 'rustra codegen' },
                  { icon: FileCode, label: 'TypeScript' },
                ]}
              />
              <a href={docHref('architecture')}>
                {ko ? '코드 생성과 명령 실행 비교하기' : 'Compare codegen vs runtime invoke'}{' '}
                <ArrowRight />
              </a>
              <a href={docHref('compatibility-contract')}>
                {ko ? 'CI에서 스키마 호환성 검사하기' : 'Verify schema compatibility in CI'}{' '}
                <ArrowRight />
              </a>
            </div>
            <div className="compare">
              <h3>{ko ? '직접 연결한 Tauri 호출' : 'Hand-written Tauri invoke'}</h3>
              <Code
                text={`type Output = { value: number };
const result = await invoke<Output>(
  'add_numbers', { input: { a: ${a}, b: ${b} } }
);`}
              />
              <h3>{ko ? 'rustra로 생성한 클라이언트' : 'Generated rustra client'}</h3>
              <Code text={`const result = await addNumbers({ a: ${a}, b: ${b} });`} />
            </div>
          </div>
        </section>

        <Benchmarks data={benchmarks} ko={ko} />

        <section className="section-ruled" id="tasks" aria-labelledby="tasks-title">
          <div className="wrap tasks-section">
            <div className="tasks-head">
              <div>
                <span className="section-kicker site-mono">
                  {ko ? '05 · 작업별 문서와 다음 행동' : '05 · DOCS BY TASK'}
                </span>
                <h2 id="tasks-title">
                  {ko ? '지금 하려는 작업에서 바로 시작하세요' : 'Start from the task in front of you'}
                </h2>
              </div>
              <a href={docHref('README')} className="tasks-all">
                {ko ? '전체 문서 지도' : 'Full docs map'} <ArrowRight aria-hidden />
              </a>
            </div>

            <div className="task-grid">
              {taskCards.map((card) => (
                <div className="task-card" key={card.tag}>
                  <div className="task-meta site-mono">
                    <card.icon size={15} aria-hidden />
                    <span>{card.tag}</span>
                  </div>
                  <h3>{card.title}</h3>
                  <p>{card.desc}</p>
                  <div className="task-actions">
                    <a href={card.primary.href} className="task-primary">
                      {card.primary.label} <ArrowRight aria-hidden />
                    </a>
                    <div className="task-links">
                      {card.links.map((item) => (
                        <a key={item.href} href={item.href}>
                          {item.label}
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section-ruled family-band" id="family" aria-labelledby="family-title">
          <div className="wrap family-grid">
            <div className="family-col">
              <span className="section-kicker site-mono">
                {ko ? '06 · UNIKIT 패밀리' : '06 · UNIKIT FAMILY'}
              </span>
              <h2 id="family-title">
                {ko ? '목적에 맞는 독립 도구를 선택하세요' : 'Independent tools with clear boundaries'}
              </h2>
              <p>
                {ko
                  ? 'rustra는 하나의 Rust 코어를 Node.js, Bun, Tauri, React Native(iOS·Android)에 타입 안전하게 연결하는 브릿지 도구입니다. UniKit 허브에서 UI 컴포넌트와 다른 패밀리 프로젝트도 함께 볼 수 있습니다.'
                  : 'rustra focuses on bridging one Rust core into Node.js, Bun, Tauri, and React Native (iOS/Android). Visit the UniKit hub to explore UI components and companion tools.'}
              </p>
              <div className="family-col-links">
                <a href={unikitHub}>
                  {ko ? 'UniKit 허브' : 'UniKit hub'} <ArrowUpRight aria-hidden />
                </a>
                <a href={docHref('compatibility-matrix')}>
                  {ko ? 'rustra 호환성 매트릭스' : 'rustra compatibility matrix'}{' '}
                  <ArrowRight aria-hidden />
                </a>
              </div>
            </div>

            <aside className="engine-card" aria-labelledby="engine-title">
              <div className="engine-head site-mono">
                <span className="engine-badge">
                  {ko ? '독립 제품' : 'Independent product'}
                </span>
                <span>macOS · Linux</span>
              </div>
              <h3 id="engine-title">UniKit Engine</h3>
              <p>
                {ko
                  ? '기존 bare React Native 앱을 WebView 없이 실행하는 macOS·Linux용 독립 데스크톱 런타임입니다.'
                  : 'A standalone non-WebView runtime for macOS and Linux built to run existing bare React Native apps.'}
              </p>
              <p className="engine-boundary">
                {ko
                  ? '모바일용 JSI 어댑터는 iOS와 Android용입니다. 데스크톱에서도 같은 Rust 함수를 호출하려면 Engine에서 별도로 확인하세요.'
                  : 'The mobile JSI adapter targets iOS and Android. Test your Rust calls separately on the desktop runtime.'}
              </p>
              <div className="engine-links">
                <a href={unikitEngine}>
                  {ko ? 'UniKit Engine 살펴보기' : 'Explore UniKit Engine'}{' '}
                  <ArrowUpRight aria-hidden />
                </a>
                <a href={unikitEngineDocs}>
                  {ko ? 'Engine 문서' : 'Engine docs'} <ArrowUpRight aria-hidden />
                </a>
              </div>
            </aside>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap footer-bar">
          <div className="footer-brand">
            <SiteBrand />
            <span className="site-mono">v0.17.0</span>
          </div>
          <nav className="footer-links" aria-label={ko ? '하단 링크' : 'Footer links'}>
            <a href={docHref('learn')}>{ko ? '문서' : 'Docs'}</a>
            <a href={docHref('README')}>{ko ? '전체 문서 지도' : 'Docs map'}</a>
            <a href={unikitHub}>
              UniKit <ArrowUpRight aria-hidden />
            </a>
            <a href={unikitEngine}>
              UniKit Engine <ArrowUpRight aria-hidden />
            </a>
            <a href={unikitEngineDocs}>
              {ko ? 'Engine 문서' : 'Engine docs'} <ArrowUpRight aria-hidden />
            </a>
            <a href={github}>
              GitHub <ArrowUpRight aria-hidden />
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
