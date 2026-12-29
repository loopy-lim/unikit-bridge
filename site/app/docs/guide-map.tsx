import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Braces,
  Cable,
  FileCode,
  Layers,
  Monitor,
  Package,
  Play,
  Settings,
  Smartphone,
  Terminal,
  Wrench,
} from 'lucide-react';
import { Pipeline } from '@/components/site/pipeline';
import { url } from './content';
import { platforms } from '@/components/site/hosts';

const ENGINE_URL = 'https://unikit.ll3.kr/engine';
const ENGINE_DOCS_URL = 'https://unikit.ll3.kr/docs?topic=engine';

export function GuideMap({
  path,
  ko,
  sections,
}: {
  path: string;
  ko: boolean;
  sections: { level: string; id: string; text: string }[];
}) {
  const headings = sections.filter((section) => section.level === 'h2');
  const step = (number: number) =>
    headings.find((section) => section.text.startsWith(`${number}.`));
  const guide = ko ? '실습 단계' : 'Guide steps';

  if (path === 'getting-started') {
    return (
      <Pipeline
        label={guide}
        stages={[
          { icon: Terminal, label: ko ? '설치' : 'Install', target: step(1) },
          { icon: Braces, label: ko ? '계산기 예제' : 'Calculator', target: step(2) },
          { icon: FileCode, label: 'TypeScript', target: step(3) },
          { icon: Play, label: ko ? '실행·테스트' : 'Run tests', target: step(5) },
        ].map(({ target, ...stage }) => ({ ...stage, href: target && `#${target.id}` }))}
      />
    );
  }

  if (path === 'README') {
    const tasks = [
      {
        icon: Terminal,
        label: ko ? '첫 실행' : 'First call',
        title: ko ? '5분 안에 첫 Rust 명령 호출하기' : 'Call your first Rust command',
        desc: ko
          ? 'add(20, 22)가 42를 반환하는지 확인하고 Rust 함수를 수정해 다시 호출합니다.'
          : 'Check that add(20, 22) returns 42, then edit the Rust function and call it again.',
        href: url('learn', ko),
        next: ko ? '실습 시작' : 'Start walkthrough',
      },
      {
        icon: Cable,
        label: ko ? '호스트 연결' : 'Connect a host',
        title: ko ? 'Node · Bun · Tauri · React Native' : 'Node, Bun, Tauri, React Native',
        desc: ko
          ? '전송 방식(stdio·FFI·WebView IPC·JSI)을 고르고 기존 앱에 연결합니다.'
          : 'Choose your transport (stdio, FFI, WebView IPC, JSI) and wire an app.',
        href: url('extending/transport-guide', ko),
        next: ko ? '전송 방식 선택' : 'Transport guide',
      },
      {
        icon: Layers,
        label: ko ? 'API 설계' : 'Author APIs',
        title: ko ? '명령, 일반 함수, 이벤트와 채널' : 'Commands, plain functions, events',
        desc: ko
          ? '#[command] 매크로, 무매크로 함수 등록, 스트리밍 이벤트와 채널을 다룹니다.'
          : 'Use #[command] macros, plain function registration, events, and channels.',
        href: url('rust-api-guide', ko),
        next: ko ? 'Rust API 가이드' : 'Rust API guide',
      },
      {
        icon: Wrench,
        label: ko ? '문제 해결' : 'Troubleshooting',
        title: ko ? 'doctor, 오류 코드, 스키마 변경' : 'doctor, error codes, migrations',
        desc: ko
          ? '환경 점검, 분류된 오류 코드 조회, rustra diff 호환성 검사를 확인합니다.'
          : 'Run doctor checks, look up error codes, and verify schema compatibility.',
        href: url('development-hurdles', ko),
        next: ko ? '개발 허들 가이드' : 'Hurdles guide',
      },
    ];
    return (
      <section className="docs-hub" aria-label={ko ? '작업별 문서 시작' : 'Docs by task'}>
        <div className="docs-hub-grid">
          {tasks.map((task) => (
            <a key={task.href} href={task.href} className="docs-hub-card">
              <span className="docs-hub-tag site-mono">
                <task.icon size={15} aria-hidden />
                {task.label}
              </span>
              <strong>{task.title}</strong>
              <p>{task.desc}</p>
              <span className="docs-hub-next">
                {task.next} <ArrowRight size={15} aria-hidden />
              </span>
            </a>
          ))}
        </div>
        <aside className="docs-engine-callout" aria-label="UniKit Engine">
          <div>
            <span className="docs-engine-badge site-mono">
              {ko ? '독립 제품 · macOS / Linux' : 'Independent product · macOS / Linux'}
            </span>
            <strong>UniKit Engine</strong>
            <p>
              {ko
                ? '기존 bare React Native 앱을 WebView 없이 실행하는 macOS·Linux용 독립 런타임입니다. rustra와 별개 제품이며 호환성이나 결합 실행은 별도 검증 전까지 보장하지 않습니다.'
                : 'A standalone non-WebView runtime for macOS and Linux built for existing bare React Native apps. Separate from rustra; compatibility or combined usage is not assumed.'}
            </p>
          </div>
          <div className="docs-engine-links">
            <a href={ENGINE_URL}>
              {ko ? 'UniKit Engine' : 'UniKit Engine'} <ArrowUpRight size={15} aria-hidden />
            </a>
            <a href={ENGINE_DOCS_URL}>
              {ko ? 'Engine 문서' : 'Engine docs'} <ArrowUpRight size={15} aria-hidden />
            </a>
          </div>
        </aside>
      </section>
    );
  }

  if (path === 'learn') {
    return (
      <div className="journeys">
        <a href={headings[0] ? `#${headings[0].id}` : url('learn', ko)}>
          <Terminal size={17} aria-hidden />
          {ko ? '로컬에서 실행' : 'Run locally'}
        </a>
        <a href={url('extending/transport-guide', ko)}>
          <Monitor size={17} aria-hidden />
          {ko ? '앱 연결' : 'Connect an app'}
        </a>
        <a href={url('architecture', ko)}>
          <Braces size={17} aria-hidden />
          {ko ? '동작 원리' : 'How it works'}
        </a>
        <a href={url('README', ko)}>
          <BookOpen size={17} aria-hidden />
          {ko ? '전체 문서 지도' : 'Docs map'}
        </a>
      </div>
    );
  }

  if (path === 'extending/tauri-setup' || path === 'extending/react-native-setup') {
    const tauri = path === 'extending/tauri-setup';
    const stages = [
      { icon: Package, label: 'Rust', target: step(1) },
      { icon: Settings, label: 'unikit.json', target: step(2) },
      {
        icon: tauri ? Monitor : Smartphone,
        label: tauri ? 'Tauri' : 'React Native',
        target: step(tauri ? 4 : 3),
      },
      { icon: FileCode, label: 'TypeScript', target: step(tauri ? 6 : 4) },
    ];
    return (
      <Pipeline
        label={guide}
        stages={stages.map(({ target, ...stage }) => ({
          ...stage,
          href: target && `#${target.id}`,
        }))}
      />
    );
  }

  if (!['extending/transport-guide', 'compatibility-matrix'].includes(path)) return null;
  return (
    <table className="host-matrix">
      <caption>{ko ? '플랫폼별 연결 방법' : 'Host connections'}</caption>
      <thead>
        <tr>
          <th>{ko ? '가이드' : 'Guide'}</th>
          <th>{ko ? '기본 연결' : 'Default transport'}</th>
          <th>{ko ? '생성 파일' : 'Generated file'}</th>
        </tr>
      </thead>
      <tbody>
        {Object.values(platforms).map(({ name, transport, entry, guide, icon: Icon }) => (
          <tr key={name}>
            <th scope="row">
              <a href={url(guide, ko)}>
                <Icon size={16} aria-hidden />
                {name}
              </a>
            </th>
            <td>{transport}</td>
            <td>{entry.replace(/\.js$/, '')}.ts</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
