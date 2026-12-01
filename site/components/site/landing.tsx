import Link from "next/link";
import { SiteBrand } from "./brand";
import { CodeSample, HighlightedCode } from "./code-sample";
import { ECHO_FUNCTION, ExamplesSection } from "./examples";
import { FamilyFlow } from "./family-flow";
import { ThemeToggle } from "./site-theme";

const CTA_PRIMARY_CLASS =
  "site-focusable inline-flex h-10 items-center justify-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90";
const CTA_SECONDARY_CLASS =
  "site-focusable inline-flex h-10 items-center justify-center rounded-md border border-border bg-background px-5 text-sm font-medium text-foreground transition-colors hover:bg-accent";

const GITHUB_URL = "https://github.com/loopy-lim/unikit-bridge";
const DOCS_URL =
  "https://github.com/loopy-lim/unikit-bridge/blob/main/docs/getting-started.md";
const NPM_URL = "https://www.npmjs.com/package/@unikit-bridge/rustra";

export function SiteNav() {
  return (
    <header className="border-b border-border/80 bg-background">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <SiteBrand />
        <nav aria-label="주요 메뉴" className="flex items-center gap-2.5 text-sm sm:gap-3">
          <a href="https://unikit.ll3.kr" className="site-focusable hidden text-muted-foreground hover:text-foreground lg:inline">UniKit</a>
          <a
            href="/#install"
            className="site-focusable hidden text-muted-foreground transition-colors hover:text-foreground sm:inline"
          >
            문서
          </a>
          <a
            href="/#examples"
            className="site-focusable hidden text-muted-foreground transition-colors hover:text-foreground md:inline"
          >
            코드 예제
          </a>
          <a
            href={GITHUB_URL}
            className="site-focusable hidden text-muted-foreground transition-colors hover:text-foreground sm:inline"
            rel="noreferrer"
            target="_blank"
          >
            GitHub
          </a>
          <Link href="/playground" className="site-focusable whitespace-nowrap text-muted-foreground hover:text-foreground">플레이그라운드</Link>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="family-hero border-b border-border/70">
      <div className="family-shell">
        <div className="family-copy min-w-0">
          <h1 className="family-wordmark">rustra</h1>
          <p className="family-tagline mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">Rust 코어를 TS에서 호출.</p>
          <p className="mt-3 text-sm text-muted-foreground">Node · Bun · Tauri · React Native</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/playground" className={CTA_PRIMARY_CLASS}>브라우저에서 실행</Link>
            <a href="#examples" className={CTA_SECONDARY_CLASS}>코드 예제</a>
          </div>
        </div>
        <FamilyFlow
          presentation="exchange"
          title="Rust 함수 호출" replayLabel="다시 재생" routesLabel="클라이언트 대상"
          file="src/lib.rs" code={<HighlightedCode code={ECHO_FUNCTION} language="rust" />} build="unikit codegen"
          routes={[
            { id: "node", label: "Node", outputs: ["TypeScript 클라이언트", "N-API · Frame"] },
            { id: "bun", label: "Bun", outputs: ["TypeScript 클라이언트", "Bun FFI · Frame"] },
            { id: "tauri", label: "Tauri", outputs: ["TypeScript 클라이언트", "Tauri IPC · Frame"] },
            { id: "native", label: "RN", outputs: ["TypeScript 클라이언트", "React Native · Frame"] },
          ]}
        />
      </div>
    </section>
  );
}

function ValueSection() {
  return (
    <section
      id="why"
      className="scroll-mt-20 border-b border-border/60 py-14 sm:py-16 lg:py-20"
    >
      <div className="site-section-in mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="site-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          언제 쓰면 좋나요?
        </h2>
        <dl className="mt-4 grid gap-4 border-y border-border py-4 sm:grid-cols-2 sm:gap-8">
          <div>
            <dt className="text-sm font-semibold">기존 Rust 로직을 재사용할 때</dt>
            <dd className="mt-1 text-sm text-muted-foreground">검증이나 파일 처리 코드를 TypeScript로 다시 쓰지 않고 호출하세요.</dd>
          </div>
          <div>
            <dt className="text-sm font-semibold">같은 코어를 여러 앱에 연결할 때</dt>
            <dd className="mt-1 text-sm text-muted-foreground">Rust 계약 하나에서 Node·Bun·Tauri·React Native 클라이언트를 생성하세요.</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

function InstallSection() {
  return (
    <section
      id="install"
      className="scroll-mt-20 border-b border-border/60 py-14 sm:py-16 lg:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="site-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          설치 문서
        </h2>
        <p className="mt-3 text-sm text-muted-foreground">Rust · Bun 1.4 이상 · Node.js. Cargo 패키지가 아직 게시되지 않아 저장소에서 실행합니다.</p>
        <div className="mt-4 max-w-3xl">
          <CodeSample title="Node 예제 실행 · 터미널" language="sh" code={`git clone https://github.com/loopy-lim/unikit-bridge.git
cd unikit-bridge
bun run try:node`} />
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a
            href={DOCS_URL}
            className={CTA_PRIMARY_CLASS}
            rel="noreferrer"
            target="_blank"
          >
            전체 가이드 · GitHub
          </a>
          <a
            href={NPM_URL}
            className={CTA_SECONDARY_CLASS}
            rel="noreferrer"
            target="_blank"
          >
            npm 패키지
          </a>
          <a href="#examples" className={CTA_SECONDARY_CLASS}>생성되는 코드 보기</a>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border/60 py-10">
      <div className="mx-auto max-w-7xl px-4 text-center text-xs text-muted-foreground sm:px-6 lg:px-8">
        rustra — one Rust core, typed clients, Frame wire
      </div>
    </footer>
  );
}

export function LandingPage() {
  return (
    <div className="site-canvas">
      <SiteNav />
      <main>
        <Hero />
        <ValueSection />
        <InstallSection />
        <ExamplesSection repoUrl={GITHUB_URL} />
      </main>
      <Footer />
    </div>
  );
}
