import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { navigation, paths, render, url } from './content';
import { diagram } from './diagrams';
import { benchmarkSummary } from '../benchmarks';
import MarkdownIt from 'markdown-it';

test('all public Markdown pairs have distinct routes and searchable titles', () => {
  const files = ['', 'extending/', 'migrations/'].flatMap((dir) =>
    readdirSync(`../docs/${dir}`)
      .filter((file) => file.endsWith('.md'))
      .map((file) => dir + file),
  );
  assert.deepEqual(files.sort(), paths.flatMap((path) => [`${path}.md`, `${path}.ko.md`]).sort());
  const urls = new Set<string>();
  for (const ko of [true, false]) {
    for (const page of navigation(ko).flatMap((group) => group.pages)) {
      assert.ok(page.title);
      if (!ko && page.href === '/docs/performance-evaluation') {
        assert.match(page.title, /Korean only/);
        continue;
      }
      assert.ok(!urls.has(page.href), page.href);
      urls.add(page.href);
    }
  }
});

test('highlighting keeps code escaped and prose search includes error codes', () => {
  const { body } = render('getting-started', true);
  assert.match(body, /data-label="Rust"/);
  assert.match(body, /class="hljs-keyword"/);
  assert.ok(body.includes('&lt;AddNumbersOutput&gt;'));
  assert.ok(!body.includes('<AddNumbersOutput>'));
  for (const ko of [true, false]) {
    assert.match(render('learn', ko).body, /<details class="answer">/);
    const { sections, body } = render('error-codes', ko);
    const errors = navigation(ko)
      .flatMap((group) => group.pages)
      .find((page) => page.href === url('error-codes', ko));
    const rows = errors?.sections.filter((section) => section.level === 'tr');
    assert.equal(rows?.length, 31);
    for (const row of rows) assert.ok(body.includes(`id="${row.id}"`));
    assert.ok(sections.some((section) => section.body.includes('invoke.backpressure')));
  }
});

test('document maintenance markers stay out of rendered examples and tables', () => {
  for (const ko of [true, false]) {
    for (const path of ['getting-started', 'rust-api-guide', 'compatibility-matrix']) {
      const { lead, body } = render(path, ko);
      assert.doesNotMatch(lead + body, /docs:sync:|prettier-ignore|release:versions:/);
    }
  }
});

test('only the release note is collapsed in the setup guide', () => {
  for (const ko of [true, false]) {
    const { lead } = render('getting-started', ko);
    assert.match(
      lead,
      /<details class="release-notes">[\s\S]*?<blockquote>[\s\S]*?<\/blockquote>\s*<\/details>/,
    );
    if (!ko) assert.match(lead, /<\/details>[\s\S]*Names to know/);
  }
});

test('section disclosures retain heading targets, code and architecture routes', () => {
  for (const ko of [true, false]) {
    const guide = render('getting-started', ko);
    assert.ok(guide.grouped);
    assert.match(guide.body, /<details class="doc-part"><summary><h2 id=/);
    assert.match(guide.body, /<details class="doc-part" open><summary><h3 id=/);
    for (const section of guide.sections) assert.ok(guide.body.includes(`id="${section.id}"`));
    const { body } = render('architecture', ko);
    assert.match(body, /<figure class="routes">/);
    assert.match(body, /EngineClient\.invoke\(\)/);
    assert.match(body, /generated\.write_schema_to_dir/);
    for (const entry of ['node', 'bun', 'tauri', 'react-native']) {
      assert.ok(body.includes(`<span>${entry}.ts</span>`));
    }
    const { codes } = render('error-codes', ko);
    assert.equal(codes.length, 31);
    assert.ok(codes.some(({ id }) => id === 'code-transport.timeout'));
  }
});

test('text diagrams become labeled icon trees, sequences and measured bars', () => {
  for (const ko of [true, false]) {
    const guide = render('getting-started', ko).body;
    assert.match(guide, /class="doc-tree"/);
    assert.match(guide, /#diagram-folder/);
    assert.match(guide, /class="doc-sequence"/);
    assert.match(render('rust-api-guide', ko).body, /#diagram-command/);
    assert.match(render('extending/adding-host', ko).body, /#diagram-branch/);
    const architecture = render('architecture', ko).body;
    assert.equal(architecture.match(/class="doc-tree"/g)?.length, 3);
    assert.match(architecture, /class="doc-sequence"/);
    assert.match(architecture, /#diagram-native/);
    assert.equal(render('benchmarks', ko).body.match(/class="timings"/g)?.length, 2);
  }
  const escape = new MarkdownIt().utils.escapeHtml;
  const tree = diagram('repo/\n└── <img>.ts    # <script>', escape);
  assert.ok(tree?.includes('&lt;img&gt;.ts') && tree.includes('&lt;script&gt;'));
  assert.equal(diagram('repo/\n├── foo\nnot a branch', escape), undefined);
});

test('both benchmark charts render with readable values in each language', () => {
  for (const ko of [true, false]) {
    const { body } = render('benchmarks', ko);
    assert.equal(body.match(/<figure class="docs-chart">/g)?.length, 2);
    assert.doesNotMatch(body, /xychart-beta/);
    assert.match(body, /<span>Frame<\/span>.*?<b>0\.13<\/b>/);
  }
});

test('landing medians match the published mobile cohorts and controlled Node run', () => {
  const { android, ios, nodeRatio } = benchmarkSummary();
  assert.equal(android.count, 21);
  assert.equal(ios.count, 42);
  assert.equal(nodeRatio.toFixed(2), '1.88');
  for (const ko of [true, false]) {
    const { body } = render('benchmarks', ko);
    for (const result of [android, ios]) {
      for (const lane of [result.unikit, result.nitro, result.nitroAsync]) {
        assert.deepEqual(
          lane.map(({ mode }) => mode),
          ['single', 'promiseAll', 'batch'],
        );
        for (const { value } of lane) assert.ok(body.includes(`${value.toFixed(3)} (`));
      }
    }
  }
});

test('local article links and section anchors resolve in both languages', () => {
  const pages = new Map<string, string>();
  for (const path of paths) {
    for (const ko of [true, false]) {
      if (!pages.has(url(path, ko))) {
        const { lead, body } = render(path, ko);
        pages.set(url(path, ko), lead + body);
      }
    }
  }
  for (const [source, html] of pages) {
    for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="((?:\/docs|#)[^"]*)"/g)) {
      const [target, id] = decodeURIComponent(href).split('#');
      const destination = pages.get(target || source);
      assert.ok(destination && (!id || destination.includes(`id="${id}"`)), `${source} → ${href}`);
    }
  }
});

test('docs hub links to UniKit Engine as an independent product and preserves benchmark anchors', () => {
  for (const ko of [true, false]) {
    for (const path of ['README', 'extending/react-native-setup']) {
      const { body } = render(path, ko);
      const hrefs = new Set(
        Array.from(body.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g), (match) => match[1]),
      );
      assert.ok(hrefs.has('https://unikit.ll3.kr/engine'), `${path}: missing Engine link`);
      assert.ok(
        hrefs.has('https://unikit.ll3.kr/docs?topic=engine'),
        `${path}: missing Engine docs link`,
      );
    }
    const bench = render('benchmarks', ko).body;
    const anchors = ko
      ? [
          'android-hermes-release-단건과-32건-배치',
          'ios-시뮬레이터-hermes-release-단건과-32건-배치',
          'nodejs-배치-처리량',
        ]
      : [
          'android-hermes-release-single-calls-and-batches-of-32',
          'ios-simulator-hermes-release-single-calls-and-batches-of-32',
          'nodejs-batch-throughput',
        ];
    for (const anchor of anchors) {
      assert.ok(bench.includes(`id="${anchor}"`), `missing benchmark anchor ${anchor}`);
    }
  }
});
