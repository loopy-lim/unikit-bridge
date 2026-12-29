import { SiteBrand } from "@/components/site/brand";
import { ThemeToggle } from "@/components/site/site-theme";
import { navigation, paths, render, url } from "../content";
import { Search, ArticleTools, ExpandSections } from "../tools";
import { Echo, Flow, ErrorLookup } from "../examples";
import { GuideMap } from "../guide-map";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Cable,
  Library,
  Wrench,
  ChartNoAxesColumn,
  ChevronRight,
  ListTree,
  PanelLeft,
} from "lucide-react";
import { DiagramSymbols } from "../diagram-icons";
import "../diagrams.css";
import "../docs.css";
import "../lab.css";

const icons = [BookOpen, Cable, Library, Wrench, ChartNoAxesColumn];
const GITHUB_URL = "https://github.com/loopy-lim/unikit-bridge";
const ENGINE_URL = "https://unikit.ll3.kr/engine";
const ENGINE_DOCS_URL = "https://unikit.ll3.kr/docs?topic=engine";

function nextActions(path: string, chapterIndex: number, ko: boolean) {
  const mk = (target: string, labelKo: string, labelEn: string, noteKo: string, noteEn: string) => ({
    href: url(target, ko),
    label: ko ? labelKo : labelEn,
    note: ko ? noteKo : noteEn,
  });

  if (path === "learn") {
    return [
      mk("getting-started", "계산기 만들기", "Build a calculator", "입력·출력 타입과 오류 처리", "Typed structs & error handling"),
      mk("function-registration", "일반 함수 등록", "Register plain functions", "매크로 없이 기존 Rust 함수 연결", "Reuse Rust functions without macros"),
      mk("extending/transport-guide", "앱 호스트 연결", "Connect an app host", "Node · Bun · Tauri · React Native", "Node, Bun, Tauri, or React Native"),
    ];
  }
  if (path === "README") {
    return [
      mk("learn", "첫 Rust 명령 호출하기", "Call your first Rust command", "5분 실습으로 시작", "Start the 5-minute walkthrough"),
      mk("extending/transport-guide", "전송 방식 선택", "Choose a transport", "호스트별 어댑터 비교", "Compare host adapters"),
      mk("development-hurdles", "개발 허들 가이드", "Development hurdles", "doctor 점검과 문제 해결", "doctor checks & troubleshooting"),
    ];
  }
  if (chapterIndex === 1) {
    return [
      mk("compatibility-matrix", "호환성 매트릭스", "Compatibility matrix", "호스트별 지원 기능 비교", "Feature support by adapter"),
      mk("platform-permissions", "플랫폼 권한 가이드", "Platform permissions", "OS 권한과 capability 계약", "OS permissions & capability gates"),
      mk("development-hurdles", "개발 허들 가이드", "Development hurdles", "빌드·코드젠·네이티브 드리프트 점검", "Build, codegen, and drift checks"),
    ];
  }
  if (chapterIndex === 2) {
    return [
      mk("error-codes", "에러 코드 표", "Error codes reference", "UnikitErrorCode 분류와 재시도 규칙", "UnikitErrorCode table & retryability"),
      mk("compatibility-matrix", "호환성 매트릭스", "Compatibility matrix", "기능 × 어댑터 지원 범위", "Feature × adapter support"),
      mk("development-hurdles", "개발 허들 가이드", "Development hurdles", "doctor와 드리프트 게이트", "doctor and drift gates"),
    ];
  }
  if (chapterIndex === 3) {
    return [
      mk("error-codes", "에러 코드 표", "Error codes reference", "오류 코드별 원인·복구 확인", "Inspect causes by error code"),
      mk("compatibility-contract", "호환성 계약", "Compatibility contract", "EngineClient 안정성 기준", "EngineClient stability gates"),
      mk("README", "전체 문서 지도", "Full docs map", "작업별 진입 경로로 돌아가기", "Back to task-based entry"),
    ];
  }
  return [
    mk("extending/transport-guide", "전송 방식 선택", "Choose a transport", "앱 환경에 맞는 어댑터 연결", "Connect your target host"),
    mk("rust-api-guide", "Rust API 가이드", "Rust API guide", "매크로와 빌더 패턴 정리", "Macros and builder patterns"),
    mk("README", "전체 문서 지도", "Full docs map", "다른 작업별 문서 탐색", "Browse all docs by task"),
  ];
}

export const dynamicParams = false;
export function generateStaticParams() {
  const routes = new Set(paths.flatMap((path) => [url(path, true), url(path, false)]));
  return Array.from(routes, (route) => ({ slug: route.split("/").slice(2) }));
}

type Props = { params: Promise<{ slug?: string[] }> };
async function current({ params }: Props) {
  const { slug = [] } = await params;
  const ko = slug[0] !== "en";
  const path = (ko ? slug : slug.slice(1)).join("/") || "learn";
  return { ko, path, ...render(path, ko) };
}

export async function generateMetadata(props: Props) {
  const { title, ko, path } = await current(props);
  const pageTitle = `${title} · rustra`;
  const description = ko ? `rustra 문서: ${title}` : `rustra documentation: ${title}`;
  return {
    title: pageTitle,
    description,
    openGraph: {
      title: pageTitle,
      description,
      url: url(path, ko),
      siteName: "rustra",
      locale: ko ? "ko_KR" : "en_US",
      type: "article",
    },
    twitter: { card: "summary", title: pageTitle, description },
  };
}

export default async function Docs(props: Props) {
  const { ko, path, sections, lead, body, grouped, codes } = await current(props);
  const groups = navigation(ko);
  const pages = groups.flatMap((group) => group.pages);
  const active = url(path, ko);
  const index = pages.findIndex((page) => page.href === active);
  const chapterIndex = groups.findIndex((group) =>
    group.pages.some((page) => page.href === active),
  );
  const chapter = groups[chapterIndex];
  const recommended = nextActions(path, chapterIndex, ko).filter((item) => item.href !== active);

  const quickTasks = [
    { href: url("learn", ko), label: ko ? "첫 호출" : "First call" },
    { href: url("extending/transport-guide", ko), label: ko ? "호스트" : "Hosts" },
    { href: url("error-codes", ko), label: ko ? "오류 코드" : "Errors" },
    { href: url("README", ko), label: ko ? "전체 지도" : "All docs" },
  ];

  const menu = (
    <div className="docs-nav-wrap">
      <div className="docs-quick-tasks" aria-label={ko ? "빠른 이동" : "Quick jumps"}>
        {quickTasks.map((item) => (
          <a
            key={item.href}
            href={item.href}
            aria-current={item.href === active ? "page" : undefined}
          >
            {item.label}
          </a>
        ))}
      </div>
      <nav aria-label={ko ? "문서" : "Documentation"}>
        {groups.map((group, i) => {
          const Icon = icons[i] ?? BookOpen;
          return (
            <details className="docs-group" key={group.label} open={group === chapter}>
              <summary>
                <Icon aria-hidden size={16} />
                {group.label}
                <ChevronRight aria-hidden size={15} />
              </summary>
              <div className="docs-group-links">
                {group.pages.map((page) => (
                  <a
                    key={page.href}
                    href={page.href}
                    aria-current={page.href === active ? "page" : undefined}
                  >
                    {page.title}
                  </a>
                ))}
              </div>
            </details>
          );
        })}
      </nav>
      <div className="sidebar-family" aria-label="UniKit Engine">
        <span className="site-mono">
          {ko ? "독립 제품 · macOS / Linux" : "Independent · macOS / Linux"}
        </span>
        <strong>UniKit Engine</strong>
        <p>
          {ko
            ? "bare RN 앱용 비웹뷰 런타임. rustra와 별개 제품(호환성 별도)."
            : "Non-WebView runtime for bare RN apps. Separate from rustra."}
        </p>
        <div className="sidebar-family-links">
          <a href={ENGINE_URL}>
            Engine <ArrowUpRight size={13} aria-hidden />
          </a>
          <a href={ENGINE_DOCS_URL}>
            {ko ? "문서" : "Docs"} <ArrowUpRight size={13} aria-hidden />
          </a>
        </div>
      </div>
    </div>
  );

  const toc = (
    <nav className="docs-toc" aria-label={ko ? "이 페이지에서" : "On this page"}>
      {sections.map((section) => (
        <a key={section.id} className={section.level} href={`#${section.id}`}>
          {section.text}
        </a>
      ))}
    </nav>
  );

  return (
    <div className="docs" lang={ko ? "ko" : "en"}>
      <header className="docs-header">
        <div className="docs-header-inner">
          <SiteBrand />
          <nav className="docs-top-links" aria-label={ko ? "상단 이동" : "Top navigation"}>
            <a href="/">{ko ? "홈" : "Home"}</a>
            <a
              href={url("README", ko)}
              aria-current={path === "README" ? "page" : undefined}
            >
              {ko ? "문서 지도" : "Docs map"}
            </a>
            <a href={ENGINE_URL} className="docs-top-external">
              Engine <ArrowUpRight size={14} aria-hidden />
            </a>
          </nav>
          <div className="docs-header-tools">
            <Search ko={ko} />
            <a
              className="docs-lang-link site-mono"
              href={url(path, !ko) === active ? url("benchmarks", false) : url(path, !ko)}
              hrefLang={ko ? "en" : "ko"}
            >
              {ko ? (url(path, false) === active ? "Benchmarks (EN)" : "EN") : "한국어"}
            </a>
            <ThemeToggle ko={ko} />
            <a className="docs-github-link" href={GITHUB_URL}>
              GitHub <ArrowUpRight size={15} aria-hidden />
            </a>
          </div>
        </div>
      </header>

      <div className="docs-grid">
        <aside className="docs-sidebar">{menu}</aside>
        <main id="main-content" tabIndex={-1}>
          <div className="docs-toolbar">
            <div className="chapter site-mono">{chapter?.label}</div>
            <details className="mobile-menu" name="navigation">
              <summary>
                <PanelLeft size={16} aria-hidden />
                {ko ? "문서 목록" : "Browse docs"}
              </summary>
              {menu}
            </details>
            {sections.length > 0 && (
              <details className="mobile-toc" name="navigation">
                <summary>
                  <ListTree size={16} aria-hidden />
                  {ko ? "목차" : "Contents"}
                </summary>
                {toc}
              </details>
            )}
            {grouped && <ExpandSections ko={ko} />}
          </div>
          <DiagramSymbols />
          <article>
            <div dangerouslySetInnerHTML={{ __html: lead }} />
            {path === "learn" && <Echo ko={ko} />}
            {codes.length > 0 && <ErrorLookup ko={ko} codes={codes} />}
            <GuideMap ko={ko} path={path} sections={sections} />
            {(path === "architecture" || path === "events-and-channels") && (
              <Flow ko={ko} path={path} />
            )}
            <div
              className={path === "learn" ? "lessons" : "chapters"}
              dangerouslySetInnerHTML={{ __html: body }}
            />
          </article>
          <ArticleTools ko={ko} />

          {recommended.length > 0 && (
            <section className="docs-next-actions" aria-labelledby="next-actions-title">
              <h2 id="next-actions-title" className="site-mono">
                {ko ? "다음 행동" : "Next steps"}
              </h2>
              <div className="docs-next-grid">
                {recommended.slice(0, 3).map((item) => (
                  <a key={item.href} href={item.href}>
                    <strong>
                      {item.label} <ArrowRight size={15} aria-hidden />
                    </strong>
                    <span>{item.note}</span>
                  </a>
                ))}
              </div>
            </section>
          )}

          <footer className="docs-pager-footer">
            {[index - 1, index + 1].map(
              (i) =>
                pages[i] && (
                  <a key={i} href={pages[i].href} rel={i < index ? "prev" : "next"}>
                    <small>
                      {i < index ? (
                        <>
                          <ArrowLeft size={15} aria-hidden />
                          {ko ? "이전" : "Previous"}
                        </>
                      ) : (
                        <>
                          {ko ? "다음" : "Next"}
                          <ArrowRight size={15} aria-hidden />
                        </>
                      )}
                    </small>
                    {pages[i].title}
                  </a>
                ),
            )}
          </footer>
        </main>

        <aside className="docs-rail" aria-label={ko ? "페이지 목차" : "Page outline"}>
          {sections.length > 0 && (
            <>
              <div className="docs-rail-title site-mono">
                {ko ? "이 페이지에서" : "On this page"}
              </div>
              {toc}
            </>
          )}
          <div className="docs-rail-links">
            <a href={url("README", ko)}>
              {ko ? "전체 문서 지도" : "Full docs map"} <ArrowRight size={14} aria-hidden />
            </a>
            <a href={ENGINE_DOCS_URL}>
              {ko ? "UniKit Engine 문서 (독립 제품)" : "UniKit Engine docs (separate)"}{" "}
              <ArrowUpRight size={14} aria-hidden />
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
}
