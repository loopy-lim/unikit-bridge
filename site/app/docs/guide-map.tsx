import {
  Braces,
  FileCode,
  Monitor,
  Package,
  Play,
  Settings,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { Pipeline } from '@/components/site/pipeline';
import { url } from './content';
import { platforms } from '@/components/site/hosts';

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
  if (path === 'learn' || path === 'README') {
    return (
      <div className="journeys">
        <a href={path === 'learn' ? `#${headings[0].id}` : url('learn', ko)}>
          <Terminal size={17} />
          {ko ? '로컬에서 실행' : 'Run locally'}
        </a>
        <a href={url('extending/transport-guide', ko)}>
          <Monitor size={17} />
          {ko ? '앱 연결' : 'Connect an app'}
        </a>
        <a href={url('architecture', ko)}>
          <Braces size={17} />
          {ko ? '동작 원리' : 'How it works'}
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
