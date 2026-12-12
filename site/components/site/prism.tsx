import Image from 'next/image';
import { ArrowRight, ArrowUpRight, Terminal } from 'lucide-react';
import { PathArt } from './path-art';
import { prismMotion } from './prism-motion';
import './prism.css';

const paths = [
  ['/docs/getting-started', 'Node · Bun', '첫 Rust 명령을 실행하세요.'],
  ['/docs/extending/react-native-setup', 'React Native', '앱에 JSI 모듈을 연결하세요.'],
  ['/docs/extending/tauri-setup', 'Tauri', '데스크톱 셸에 명령을 등록하세요.'],
];

export function PrismHero() {
  return (
    <section className="prism-intro">
      <div className="prism-stage">
        <div>
          <div className="prism-links">
            <a href="https://github.com/loopy-lim/unikit-bridge" className="site-mono">
              <Terminal size={17} aria-hidden />
              rustra <ArrowUpRight size={14} aria-hidden />
            </a>
            <a href="https://unikit.ll3.kr/">UniKit Starter ↗</a>
          </div>
          <h1>
            Rust 함수 하나를
            <br />
            여러 앱에서.
          </h1>
          <p>
            Rust 함수에서 TypeScript 클라이언트를 생성하세요. Node, Bun, React Native, Tauri에서 같은
            타입으로 호출합니다.
          </p>
          <div className="prism-actions">
            <a href="/docs">
              문서로 시작하기 <ArrowRight size={18} aria-hidden />
            </a>
            <a href="#install">설치 방법</a>
          </div>
        </div>
        <a
          className="prism-stack"
          href="#why"
          aria-label="Rust에서 TypeScript로 연결하는 방법"
          {...prismMotion}
        >
          <span className="prism-object">
            <Image src="/prism/prism-base.webp" width={1200} height={1050} alt="" loading="eager" />
            <Image src="/prism/prism-core.webp" width={1200} height={1050} alt="" loading="eager" />
            <Image src="/prism/prism-core.webp" width={1200} height={1050} alt="" loading="eager" />
            <Image src="/prism/symbol.webp" width={300} height={300} alt="" loading="eager" />
          </span>
        </a>
      </div>
      <nav className="prism-paths" aria-label="주요 기능">
        {paths.map(([href, title, text], index) => (
          <a href={href} key={href}>
            <strong>
              {title}
              <ArrowUpRight size={16} aria-hidden />
            </strong>
            <span>{text}</span>
            <PathArt index={index} />
          </a>
        ))}
      </nav>
    </section>
  );
}
