import { SiteBrand } from "@/components/site/brand";
import { ThemeToggle } from "@/components/site/site-theme";
import { navigation, paths, render, url } from "../content";
import { Search, ArticleTools } from "../tools";
import { Echo, Flow } from "../examples";
import "highlight.js/styles/github-dark.css";
import "../docs.css";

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
  const { ko, path, sections, lead, body } = await current(props);
  const groups = navigation(ko);
  const pages = groups.flatMap((group) => group.pages);
  const active = url(path, ko);
  const index = pages.findIndex((page) => page.href === active);
  const chapter = groups.find((group) => group.pages.some((page) => page.href === active));
  const menu = (
    <nav aria-label={ko ? "문서" : "Documentation"}>
      {groups.map((group) => (
        <section key={group.label}>
          <strong>{group.label}</strong>
          {group.pages.map((page) => (
            <a
              key={page.href}
              href={page.href}
              aria-current={page.href === active ? "page" : undefined}
            >
              {page.title}
            </a>
          ))}
        </section>
      ))}
    </nav>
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
      <header>
        <SiteBrand />
        <a href={url("README", ko)}>{ko ? "전체 문서" : "All docs"}</a>
        <Search ko={ko} />
        <a
          href={url(path, !ko) === active ? url("benchmarks", false) : url(path, !ko)}
          hrefLang={ko ? "en" : "ko"}
        >
          {ko ? (url(path, false) === active ? "Benchmarks (EN)" : "English") : "한국어"}
        </a>
        <ThemeToggle ko={ko} />
      </header>
      <div className="docs-grid">
        <aside>{menu}</aside>
        <main>
          <div className="docs-mobile">
            <details>
              <summary>{ko ? "문서 목록" : "Browse docs"}</summary>
              {menu}
            </details>
            <details>
              <summary>{ko ? "이 페이지에서" : "On this page"}</summary>
              {toc}
            </details>
          </div>
          <article>
            <div className="chapter">{chapter?.label}</div>
            <div dangerouslySetInnerHTML={{ __html: lead }} />
            {path === "learn" && <Echo ko={ko} />}
            {(path === "architecture" || path === "events-and-channels") && (
              <Flow ko={ko} path={path} />
            )}
            <div dangerouslySetInnerHTML={{ __html: body }} />
          </article>
          <ArticleTools ko={ko} />
          <footer>
            {[index - 1, index + 1].map(
              (i) =>
                pages[i] && (
                  <a key={i} href={pages[i].href} rel={i < index ? "prev" : "next"}>
                    <small>
                      {i < index ? (ko ? "← 이전" : "← Previous") : ko ? "다음 →" : "Next →"}
                    </small>
                    {pages[i].title}
                  </a>
                ),
            )}
          </footer>
        </main>
        <aside>
          <strong>{ko ? "이 페이지에서" : "On this page"}</strong>
          {toc}
        </aside>
      </div>
    </div>
  );
}
