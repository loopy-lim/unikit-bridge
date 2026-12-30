import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import MarkdownIt from 'markdown-it';
import GithubSlugger from 'github-slugger';
import hljs from 'highlight.js';
import { platforms } from '../../components/site/hosts';
import { diagram, icon } from './diagrams';

const groups = [
  [
    '배우기',
    'Learn',
    [
      'learn',
      'README',
      'getting-started',
      'function-registration',
      'events-and-channels',
      'architecture',
      'glossary',
    ],
  ],
  [
    '호스트 연결',
    'Connect a host',
    [
      'extending/transport-guide',
      'extending/tauri-setup',
      'extending/react-native-setup',
      'extending/uniffi-bindings',
      'platform-permissions',
      'extending/adding-host',
    ],
  ],
  [
    '레퍼런스',
    'Reference',
    [
      'rust-api-guide',
      'error-codes',
      'compatibility-matrix',
      'synchronous-bindings',
      'complex-codecs',
      'wire-format',
      'dev-tier',
      'library-author-rules',
    ],
  ],
  [
    '문제 해결과 업데이트',
    'Troubleshooting and upgrades',
    [
      'development-hurdles',
      'registry-onboarding',
      'migration-guide',
      'versioning-policy',
      'migrations/package-consolidation',
      'migrations/rust-0.13-to-0.14',
      'migrations/0.17-to-0.18',
      'migrations/0.16-to-0.17',
      'migrations/0.11-to-0.12',
      'migrations/post-0.9-frame-and-audit',
      'migrations/0.5-to-0.6',
      'migrations/0.3-to-0.4',
    ],
  ],
  [
    '성능과 검증',
    'Performance and verification',
    [
      'benchmarks',
      'performance-evaluation',
      'measurement-runbook',
      'verification-checklist',
      'compatibility-contract',
      'safety-contract',
      'threat-model',
      'security-audit',
      'gate-map',
      'release-matrix',
      'release-procedure',
    ],
  ],
] as const;

export const paths: string[] = groups.flatMap(([, , pages]) => [...pages]);
export function url(path: string, ko: boolean) {
  const prefix = ko || path === 'performance-evaluation' ? '/docs' : '/docs/en';
  return path === 'learn' ? prefix : `${prefix}/${path}`;
}

function filename(path: string, ko: boolean) {
  return `docs/${path}${ko ? '.ko' : ''}.md`;
}

export function resolveLink(href: string, path: string, ko: boolean) {
  if (/^(?:[a-z]+:|[#/?])/i.test(href)) return href;
  const [file, hash = ''] = href.split('#');
  const target = posix.join(posix.dirname(filename(path, ko)), file);
  const key = target.replace(/^docs\//, '').replace(/(?:\.ko)?\.md$/, '');
  if (target.startsWith('docs/') && target.endsWith('.md') && paths.includes(key)) {
    const translated = target.endsWith('.ko.md') || (ko && !hash && key !== path);
    return url(key, translated) + (hash ? `#${hash}` : '');
  }
  return `https://github.com/loopy-lim/unikit-bridge/${file.endsWith('/') ? 'tree' : 'blob'}/main/${target}${hash ? `#${hash}` : ''}`;
}

const md = new MarkdownIt({
  highlight(code, language) {
    if (!language || !hljs.getLanguage(language)) return '';
    return hljs.highlight(code, { language, ignoreIllegals: true }).value;
  },
});

const languages: Record<string, string> = {
  ts: 'TypeScript',
  typescript: 'TypeScript',
  rust: 'Rust',
  bash: 'Terminal',
  sh: 'Terminal',
  json: 'JSON',
  toml: 'TOML',
  yaml: 'YAML',
  cpp: 'C++',
  swift: 'Swift',
  kotlin: 'Kotlin',
};
function barChart(source: string) {
  const match = source
    .trim()
    .match(
      /^xychart-beta\s+title "([^"]+)"\s+x-axis (\[.*\])\s+y-axis "([^"]+)" 0 --> ([\d.]+)\s+bar \[([\d., ]+)\]$/,
    );
  if (!match) return;
  const [, title, axis, unit, maximum, series] = match;
  const labels = Array.from(axis.matchAll(/"([^"]+)"/g), (item) => item[1]);
  const values = series.split(',').map(Number);
  const limit = Number(maximum);
  if (
    !(limit > 0) ||
    labels.length !== values.length ||
    values.some((value) => !Number.isFinite(value) || value > limit)
  )
    return;
  const escape = md.utils.escapeHtml;
  const bars = values.map(
    (value, i) =>
      `<div><span>${escape(labels[i])}</span><svg aria-hidden="true" width="100%" height="12"><rect rx="3" height="12" width="${(100 * value) / limit}%" fill="currentColor"/></svg><b>${value}</b></div>`,
  );
  return `<figure class="docs-chart"><figcaption>${escape(title)}</figcaption><small>${escape(unit)}</small>${bars.join('')}</figure>`;
}

const fence = md.renderer.rules.fence!;
md.renderer.rules.fence = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  if (token.info.trim() === 'mermaid') {
    const chart = barChart(token.content);
    if (chart) return chart;
  }
  if (!token.info.trim() || token.info.trim() === 'text') {
    const visual = diagram(token.content, md.utils.escapeHtml);
    if (visual) return visual;
  }
  const block = fence(tokens, index, options, env, renderer);
  const label = languages[tokens[index].info.trim()];
  return typeof label === 'string' ? block.replace('<pre>', `<pre data-label="${label}">`) : block;
};
const markers = new Set([
  '<!-- prettier-ignore -->',
  '<!-- docs:sync:end -->',
  '<!-- release:versions:begin -->',
  '<!-- release:versions:end -->',
]);
md.block.ruler.before('paragraph', 'docs-marker', (state, start, _end, silent) => {
  const line = state.src.slice(state.bMarks[start], state.eMarks[start]).trim();
  if (!markers.has(line) && !(line.startsWith('<!-- docs:sync:begin ') && line.endsWith(' -->'))) {
    return false;
  }
  if (!silent) state.line = start + 1;
  return true;
});

const cache = new Map<string, ReturnType<typeof parse>>();

function parse(path: string, ko: boolean) {
  const source = readFileSync(join(process.cwd(), '..', filename(path, ko)), 'utf8')
    .replace(/^(?:English \| )?\[(?:English|한국어)\]\([^)]+\)(?: \| 한국어)?\s*\n/, '')
    .replace(/^<a id="[\p{L}\d-]+"><\/a>$/gmu, '');
  const tokens = md.parse(source, {});
  const slugger = new GithubSlugger();
  const sections: { id: string; text: string; level: string; body: string }[] = [];
  const codes: typeof sections = [];
  let columns: string[] = [];
  let column = 0;
  let intro = '';
  let title = path;
  for (const [index, token] of tokens.entries()) {
    if (path === 'error-codes') {
      if (token.type === 'table_open') columns = [];
      if (token.type === 'th_open') columns.push(tokens[index + 1].content);
      if (token.type === 'tr_open') column = 0;
      if (token.type === 'td_open') token.attrSet('data-field', columns[column++]);
    }
    if (
      path === 'error-codes' &&
      token.type === 'tr_open' &&
      tokens[index + 1]?.type === 'td_open'
    ) {
      const code = tokens[index + 2].children?.[0];
      if (code?.type === 'code_inline' && /^[a-z_]+(?:\.[a-z_]+)*$/.test(code.content)) {
        const id = `code-${code.content}`;
        token.attrSet('id', id);
        codes.push({ id, text: code.content, level: 'tr', body: '' });
      }
    }
    if (token.type === 'heading_open') {
      const text = tokens[index + 1].children?.map((child) => child.content).join('') ?? '';
      const id = slugger.slug(text);
      token.attrSet('id', id);
      if (token.tag === 'h1') title = text;
      if (token.tag === 'h2' || token.tag === 'h3')
        sections.push({ id, text, level: token.tag, body: '' });
    }
    if (token.type === 'inline' && tokens[index - 1]?.type !== 'heading_open') {
      const text = token.children?.map((child) => child.content).join('') + ' ';
      const section = sections.at(-1);
      if (section) section.body += text;
      else intro += text;
    }
    for (const child of token.children ?? []) {
      const href = child.attrGet('href');
      if (typeof href === 'string') child.attrSet('href', resolveLink(href, path, ko));
    }
  }
  return { title, sections, tokens, intro, codes };
}

function article(path: string, ko: boolean) {
  const key = filename(path, ko);
  if (process.env.NODE_ENV === 'development') return parse(path, ko);
  if (!cache.has(key)) cache.set(key, parse(path, ko));
  return cache.get(key)!;
}

export function navigation(ko: boolean) {
  return groups.map(([kr, en, pages]) => ({
    label: ko ? kr : en,
    pages: pages.map((path) => {
      if (!ko && path === 'performance-evaluation') {
        return {
          title: 'Performance evaluation (Korean only)',
          sections: [],
          intro: '',
          href: url(path, true),
        };
      }
      const { title, sections, intro, codes } = article(path, ko);
      return { title, sections: [...sections, ...codes], intro, href: url(path, ko) };
    }),
  }));
}

type Tokens = ReturnType<typeof md.parse>;

function headings(tokens: Tokens, tag: string) {
  return tokens.flatMap((token, index) =>
    token.type === 'heading_open' && token.tag === tag && token.level === 0 ? [index] : [],
  );
}

function architectureDiagram(ko: boolean) {
  const lanes = (Object.keys(platforms) as (keyof typeof platforms)[]).map((key) => {
    const { name, entry, transport, guide } = platforms[key];
    return `<a href="${url(guide, ko)}">${icon(key)}<strong>${name}</strong><span>${entry.replace(/\.js$/, '')}.ts</span><b>${transport}</b></a>`;
  });
  return `<figure class="routes">
    <figcaption class="sr-only">${ko ? '빌드와 실행 경로' : 'Build and runtime paths'}</figcaption>
    <strong>${ko ? '빌드' : 'Build'}</strong>
    <div class="route-line"><span>${icon('package')}Package</span>${icon('arrow')}<span>${icon('json')}schema.json</span>${icon('arrow')}<span>${icon('generate')}rustra codegen</span></div>
    <strong>${ko ? '실행' : 'Runtime'}</strong>
    <div class="route-line"><span>${icon('ts')}addNumbers()</span>${icon('arrow')}<span>${icon('adapter')}EngineClient.invoke()</span></div>
    ${icon('down')}<div class="route-lanes">${lanes.join('')}</div>${icon('down')}
    <strong>${icon('rust')}Rust · add_numbers()</strong>
  </figure>`;
}

function renderParts(
  tokens: Tokens,
  starts: number[],
  firstOpen: boolean,
  ko: boolean,
  path: string,
  nested = false,
): string {
  const renderTokens = (slice: Tokens) => md.renderer.render(slice, md.options, {});
  return starts
    .map((start, i) => {
      const heading = renderTokens(tokens.slice(start, start + 3)).replace(
        /<\/h[23]>/,
        `${icon('disclosure')}$&`,
      );
      const contents = tokens.slice(start + 3, starts[i + 1]);
      const children = nested ? [] : headings(contents, 'h3');
      let inner =
        children.length >= 3
          ? renderTokens(contents.slice(0, children[0])) +
            renderParts(contents, children, true, ko, path, true)
          : renderTokens(contents);
      if (
        path === 'architecture' &&
        contents[0]?.type === 'fence' &&
        contents[0].content.includes('Package::builder("examples.calculator")') &&
        contents[0].content.includes('EngineClient')
      ) {
        inner =
          architectureDiagram(ko) +
          `<details class="release-notes"><summary>${icon('disclosure')}${ko ? '원본 텍스트 도식' : 'Original text diagram'}</summary>${renderTokens(contents.slice(0, 1))}</details>` +
          renderTokens(contents.slice(1));
      }
      const open = firstOpen && i === 0 ? ' open' : '';
      return `<details class="doc-part"${open}><summary>${heading}</summary><div>${inner}</div></details>`;
    })
    .join('');
}

export function render(path: string, ko: boolean) {
  const { title, sections, tokens, codes } = article(path, ko);
  const starts = headings(tokens, 'h2');
  const boundary = starts[0] ?? tokens.length;
  const intro = tokens.slice(0, boundary);
  const versions =
    path === 'getting-started' ? intro.findIndex((token) => token.type === 'blockquote_open') : -1;
  let lead = md.renderer.render(versions < 0 ? intro : intro.slice(0, versions), md.options, {});
  if (versions >= 0) {
    const end =
      intro.findIndex((token) => token.type === 'blockquote_close' && token.level === 0) + 1;
    const notes = md.renderer.render(intro.slice(versions, end), md.options, {});
    const label = ko ? '릴리스 버전과 업그레이드 안내' : 'Release versions and upgrade notes';
    lead += `<details class="release-notes"><summary>${icon('disclosure')}${label}</summary>${notes}</details>`;
    lead += md.renderer.render(intro.slice(end), md.options, {});
  }
  if (path === 'error-codes' || path === 'events-and-channels') {
    const list = intro.findIndex((token) => token.type === 'bullet_list_open' && token.level === 0);
    if (list !== -1) {
      const label =
        path === 'error-codes'
          ? ko
            ? '자주 발생하는 오류와 출처'
            : 'Common errors and sources'
          : ko
            ? '예제와 호환성'
            : 'Examples and compatibility';
      lead =
        md.renderer.render(intro.slice(0, list), md.options, {}) +
        `<details class="release-notes"><summary>${icon('disclosure')}${label}</summary>${md.renderer.render(intro.slice(list), md.options, {})}</details>`;
    }
  }
  const guided = [
    'learn',
    'architecture',
    'events-and-channels',
    'getting-started',
    'README',
    'error-codes',
  ].includes(path);
  const grouped = starts.length >= 4 || guided;
  let body = grouped
    ? renderParts(tokens, starts, !guided || path === 'learn' || path === 'README', ko, path)
    : md.renderer.render(tokens.slice(boundary), md.options, {});
  if (path === 'learn') {
    const label = ko ? '정답 확인하기' : 'Show the answer';
    body = body.replace(
      /<blockquote>\s*<p>(?:정답|Answer): ([\s\S]*?)<\/p>\s*<\/blockquote>/,
      `<details class="answer"><summary>${icon('disclosure')}${label}</summary><p>$1</p></details>`,
    );
  }
  return { title, sections, lead, body, grouped, codes };
}
