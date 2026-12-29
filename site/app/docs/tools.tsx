"use client";

import { useEffect, useRef, useState } from "react";
import type { navigation } from "./content";
import { Command, FoldVertical, Search as SearchIcon, UnfoldVertical, X } from "lucide-react";

type Pages = ReturnType<typeof navigation>[number]["pages"];

function search(pages: Pages, term: string) {
  const hits: { href: string; title: string; rank: number; snippet: string }[] = [];
  function add(page: Pages[number], section?: Pages[number]["sections"][number]) {
    const heading = (section?.text ?? page.title).toLowerCase();
    const body = section?.body ?? page.intro;
    const position = term ? body.toLowerCase().indexOf(term) : -1;
    const matches = heading.includes(term);
    if (!matches && position < 0) return;
    const start = Math.max(0, position - 30);
    hits.push({
      href: section ? `${page.href}#${section.id}` : page.href,
      title: section ? `${page.title} › ${section.text}` : page.title,
      rank: heading === term ? -1 : matches ? (section ? 1 : 0) : 2,
      snippet:
        position < 0 ? "" : `${start ? "…" : ""}${body.slice(start, position + term.length + 55)}`,
    });
  }
  for (const page of pages) {
    add(page);
    for (const section of page.sections) add(page, section);
  }
  return hits.sort((a, b) => a.rank - b.rank);
}

export function Search({ ko }: { ko: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [pages, setPages] = useState<Pages>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const label = ko ? "문서 검색" : "Search docs";
  function open() {
    dialog.current?.showModal();
    if (pages) return;
    setFailed(false);
    fetch(`/docs-index/${ko ? "ko" : "en"}.json`)
      .then((response) => {
        if (!response.ok) throw new Error(response.statusText);
        return response.json();
      })
      .then(setPages)
      .catch(() => setFailed(true));
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key === "k") {
        event.preventDefault();
        trigger.current?.click();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const hits = pages && search(pages, query.trim().toLowerCase());
  return (
    <>
      <button ref={trigger} className="docs-search" onClick={open}>
        <SearchIcon aria-hidden size={16} />
        {ko ? "검색" : "Search"}{" "}
        <kbd>
          <Command aria-label="Command" size={12} /> / Ctrl K
        </kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label={label}
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current?.close();
        }}
      >
        <form
          method="dialog"
          onSubmit={(event) => {
            event.preventDefault();
            if (hits?.length) {
              dialog.current?.close();
              window.location.assign(hits[0].href);
            }
          }}
        >
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={label}
            placeholder={ko ? "제목, 본문, 오류 코드 검색" : "Search titles, text, error codes"}
          />
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label={ko ? "닫기" : "Close"}
          >
            <X size={18} aria-hidden />
          </button>
        </form>
        <nav aria-live="polite">
          {failed
            ? ko
              ? "검색을 불러오지 못했습니다."
              : "Could not load search."
            : !hits
              ? "…"
              : hits.length === 0
                ? ko
                  ? "검색 결과가 없습니다."
                  : "No results."
                : hits.slice(0, 50).map((hit) => (
                    <a key={hit.href} href={hit.href} onClick={() => dialog.current?.close()}>
                      {hit.title}
                      {hit.snippet && <small>{hit.snippet}</small>}
                    </a>
                  ))}
        </nav>
      </dialog>
    </>
  );
}

export function ExpandSections({ ko }: { ko: boolean }) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const parts = Array.from(
      document.querySelectorAll<HTMLDetailsElement>("article details.doc-part"),
    );
    const sync = () => setExpanded(parts.every((part) => part.open));
    sync();
    parts.forEach((part) => part.addEventListener("toggle", sync));
    return () => parts.forEach((part) => part.removeEventListener("toggle", sync));
  }, []);
  return (
    <button
      type="button"
      onClick={() => {
        document
          .querySelectorAll<HTMLDetailsElement>("article details.doc-part")
          .forEach((part) => {
            part.open = !expanded;
          });
      }}
    >
      {expanded ? <FoldVertical size={16} aria-hidden /> : <UnfoldVertical size={16} aria-hidden />}
      {expanded ? (ko ? "모두 접기" : "Collapse all") : ko ? "모두 펼치기" : "Expand all"}
    </button>
  );
}

export function ArticleTools({ ko }: { ko: boolean }) {
  useEffect(() => {
    const headings = Array.from(document.querySelectorAll(".docs article :is(h2,h3)[id]"));
    const links = document.querySelectorAll<HTMLAnchorElement>(".docs-toc a");
    let current: string | undefined;
    function update() {
      const id = headings.findLast(
        (h) => h.getClientRects().length && h.getBoundingClientRect().top <= 135,
      )?.id;
      if (id === current) return;
      current = id;
      links.forEach((link) => {
        if (link.getAttribute("href") === `#${id}`) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    }
    function reveal(hash: string) {
      if (!hash) return;
      let id: string;
      try {
        id = decodeURIComponent(hash.slice(1));
      } catch {
        return;
      }
      const target = document.getElementById(id);
      if (!target?.closest("article")) return;
      for (
        let part = target.closest("details");
        part;
        part = part.parentElement?.closest("details") ?? null
      ) {
        part.open = true;
      }
      target.scrollIntoView({ block: "start" });
    }
    function followHash() {
      reveal(location.hash);
    }
    function followLink(event: MouseEvent) {
      if (
        !(event.target instanceof Element) ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = event.target.closest("a");
      document
        .querySelectorAll<HTMLDetailsElement>(".docs-toolbar > details[open]")
        .forEach((menu) => {
          if (link || !menu.contains(event.target as Node)) menu.open = false;
        });
      if (link && link.href === location.href) reveal(link.hash);
    }
    followHash();
    update();
    document.addEventListener("click", followLink);
    window.addEventListener("hashchange", followHash);
    window.addEventListener("scroll", update, { passive: true });
    const menu = document.querySelector<HTMLElement>(".docs aside:first-child");
    const active = menu?.querySelector<HTMLElement>("[aria-current=page]");
    if (menu && active && active.offsetTop > menu.clientHeight - 70)
      menu.scrollTop = active.offsetTop - 100;
    const buttons = Array.from(document.querySelectorAll(".docs article pre > code"), (code) => {
      const button = document.createElement("button");
      const label = ko ? "복사" : "Copy";
      button.textContent = label;
      button.onclick = async () => {
        try {
          await navigator.clipboard.writeText(code.textContent ?? "");
          button.textContent = ko ? "복사됨" : "Copied";
        } catch {
          button.textContent = ko ? "복사 실패" : "Copy failed";
        }
        setTimeout(() => {
          button.textContent = label;
        }, 1800);
      };
      code.before(button);
      return button;
    });
    return () => {
      document.removeEventListener("click", followLink);
      window.removeEventListener("hashchange", followHash);
      window.removeEventListener("scroll", update);
      buttons.forEach((button) => button.remove());
    };
  }, [ko]);
  return null;
}
