import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  collectDocs,
  collectMirrorDocs,
  stripGeneratedHeader,
  verifyDocs,
  verifyEvidencePaths,
  verifyExecutablePackageRefs,
  verifyMirrors,
} from './docs-gate.mjs';

// CLI exit 테스트에서 실제 게이트 스크립트를 spawn하기 위한 절대 경로.
const gatePath = join(resolve(dirname(fileURLToPath(import.meta.url))), 'docs-gate.mjs');

// 임시 디렉토리 fixture — 저장소의 실제 docs는 절대 건드리지 않는다(hermetic).
let tmpRoot = '';

function makeTmp() {
  tmpRoot = mkdtempSync(join(tmpdir(), 'docs-gate-test-'));
  return tmpRoot;
}

afterEach(() => {
  if (tmpRoot) {
    rmSync(tmpRoot, { recursive: true, force: true });
    tmpRoot = '';
  }
});

// 생성물의 자기서술 헤더 8줄 + 뒤따르는 빈 줄 (examples/calculator/generated 실물과 동일 형태)
const GENERATED_HEADER = [
  '// ── unikit generated ────────────────────────────────────────',
  '// File:   types.ts',
  '// Source: schema.json (single source of truth for this file)',
  '// Regen:  rustra codegen --config unikit.json',
  '// Stage:  rust-probe schema → ts renderer',
  '// DO NOT EDIT — changes will be overwritten and fail codegen --check.',
  '// ────────────────────────────────────────────────────────────',
  '',
].join('\n');

/** 마커 규약 그대로의 docs:sync 영역 본문을 만든다. */
// .mjs 테스트 보조 함수 — 파라미터를 명시해 any 확산을 끊는다.
function region(path: string, bodyLines: string[], lang = 'ts') {
  return [
    `<!-- docs:sync:begin ${path} -->`,
    '',
    '<!-- prettier-ignore -->',
    `\`\`\`${lang}`,
    ...bodyLines,
    '```',
    '',
    '<!-- docs:sync:end -->',
  ].join('\n');
}

/** root 밑에 문서와 참조 파일을 쓰고 root를 돌려준다. */
function fixture(...pairs: string[]) {
  const root = makeTmp();
  for (let i = 0; i < pairs.length; i += 2) {
    const path = join(root, pairs[i]!);
    mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true });
    writeFileSync(path, pairs[i + 1] ?? '');
  }
  return root;
}

void test('잘 정합된 영역은 통과한다 — 8줄 생성 헤더 뒤 본문과 일치', () => {
  const body = ['export type A = number;', 'export const x = 1;'];
  const root = fixture(
    'docs/guide.md',
    `intro\n\n${region('gen/types.ts', body)}\n\noutro\n`,
    'gen/types.ts',
    `${GENERATED_HEADER}${body.join('\n')}\n`,
  );
  const report = verifyDocs(root);
  assert.equal(report.ok, true, JSON.stringify(report.failures));
  assert.deepEqual(
    // .mjs 추론상 regions 요소가 any — 콜백 파라미터를 명시한다.
    report.regions.map((r: { doc: string; path: string }) => [r.doc, r.path]),
    [['docs/guide.md', 'gen/types.ts']],
  );
});

void test('헤더 없는 참조 파일은 전체가 본문과 비교된다', () => {
  const body = ['plain content', 'second line'];
  const root = fixture('docs/a.md', region('f.txt', body), 'f.txt', `${body.join('\n')}\n`);
  const report = verifyDocs(root);
  assert.equal(report.ok, true, JSON.stringify(report.failures));
});

void test('본문이 드리프트하면 실패하고 파일·경로·첫 불일치 줄을 이름으로 보고한다', () => {
  const body = ['export type A = number;', 'export const x = 1;'];
  const drifted = ['export type A = number;', 'export const x = 2;'];
  const root = fixture(
    'docs/guide.md',
    region('gen/types.ts', drifted),
    'gen/types.ts',
    `${GENERATED_HEADER}${body.join('\n')}\n`,
  );
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.equal(report.failures.length, 1);
  const f = report.failures[0];
  assert.match(f.message, /docs\/guide\.md/);
  assert.match(f.message, /gen\/types\.ts/);
  assert.match(f.message, /line 2 differs/);
  assert.match(f.message, /x = 2/);
  assert.match(f.message, /x = 1/);
});

void test('줄 끝 공백 하나까지도 드리프트로 잡는다 (byte-for-byte)', () => {
  const body = ['const a = 1;', 'const b = 2;'];
  const root = fixture(
    'docs/a.md',
    region('f.ts', ['const a = 1;', 'const b = 2; ']),
    'f.ts',
    `${GENERATED_HEADER}${body.join('\n')}\n`,
  );
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.match(report.failures[0].message, /line 2 differs/);
});

void test('참조 파일이 없으면 실패하고 경로를 이름으로 보고한다', () => {
  const root = fixture('docs/a.md', region('gen/missing.ts', ['x']), 'unrelated.txt', 'x\n');
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.match(report.failures[0].message, /gen\/missing\.ts/);
});

void test('끝나지 않은 begin 마커는 실패한다', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(
    join(root, 'docs/a.md'),
    ['<!-- docs:sync:begin gen/types.ts -->', '', '<!-- prettier-ignore -->', '```ts', 'x'].join(
      '\n',
    ),
  );
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  const f = report.failures[0];
  assert.match(f.message, /docs\/a\.md/);
  assert.match(f.message, /docs:sync:end/);
});

void test('begin 없는 end 마커는 실패한다', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs/a.md'), 'text\n\n<!-- docs:sync:end -->\n');
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.match(report.failures[0].message, /docs:sync:begin/);
  assert.match(report.failures[0].message, /docs\/a\.md/);
});

void test('prettier-ignore가 빠진 구조는 구조 위반으로 실패한다', () => {
  const body = ['x'];
  const broken = [
    '<!-- docs:sync:begin gen/types.ts -->',
    '',
    '```ts',
    ...body,
    '```',
    '',
    '<!-- docs:sync:end -->',
  ].join('\n');
  const root = fixture('docs/a.md', broken, 'gen/types.ts', `${GENERATED_HEADER}x\n`);
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.match(report.failures[0].message, /prettier-ignore/);
});

void test('본문 뒤 닫는 펜스가 없으면(곧장 end 마커) 구조 위반으로 실패한다', () => {
  const broken = [
    '<!-- docs:sync:begin gen/types.ts -->',
    '',
    '<!-- prettier-ignore -->',
    '```ts',
    'x',
    '<!-- docs:sync:end -->',
  ].join('\n');
  const root = fixture('docs/a.md', broken, 'gen/types.ts', `${GENERATED_HEADER}x\n`);
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.match(report.failures[0].message, /펜스|fence|```/);
});

void test('마커 없는 문서는 그대로 통과한다 (점진 채택)', () => {
  const root = fixture('docs/plain.md', '# 그냥 문서\n\n내용\n', 'unused.txt', 'unused\n');
  const report = verifyDocs(root);
  assert.equal(report.ok, true, JSON.stringify(report.failures));
  assert.equal(report.regions.length, 0);
});

void test('docs/plans/ 아래는 스캔에서 제외된다', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs/plans'), { recursive: true });
  writeFileSync(
    join(root, 'docs/plans/roadmap.md'),
    '<!-- docs:sync:begin x.ts -->\n\n<!-- docs:sync:end -->\n',
  );
  // docs/dev/plans/ 로의 이동 후에도 같다(깊이 무관 제외).
  mkdirSync(join(root, 'docs/dev/plans'), { recursive: true });
  writeFileSync(
    join(root, 'docs/dev/plans/roadmap.md'),
    '<!-- docs:sync:begin x.ts -->\n\n<!-- docs:sync:end -->\n',
  );
  const docs = collectDocs(join(root, 'docs'));
  assert.deepEqual(docs, []);
});

void test('여러 실패는 하나만이 아니라 전부 보고된다', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(
    join(root, 'docs/a.md'),
    [
      '<!-- docs:sync:begin missing-1.ts -->',
      '',
      '<!-- prettier-ignore -->',
      '```ts',
      'x',
      '```',
      '',
      '<!-- docs:sync:end -->',
      '',
      '<!-- docs:sync:begin missing-2.ts -->',
      '',
      '<!-- prettier-ignore -->',
      '```ts',
      'y',
      '```',
      '',
      '<!-- docs:sync:end -->',
    ].join('\n'),
  );
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.equal(report.failures.length, 2);
});

void test('stripGeneratedHeader — 생성 헤더 블록과 뒤따르는 빈 줄을 제거한다', () => {
  const text = `${GENERATED_HEADER}export const a = 1;\n`;
  assert.deepEqual(stripGeneratedHeader(text), ['export const a = 1;']);
});

void test('stripGeneratedHeader — 헤더가 없으면 원문을 그대로 돌려준다', () => {
  assert.deepEqual(stripGeneratedHeader('line1\nline2\n'), ['line1', 'line2']);
  assert.deepEqual(stripGeneratedHeader(''), []);
});

void test('영역이 하나도 파싱되지 못해도 failures가 있으면 ok=false를 유지한다 (fail-open 차단)', () => {
  // 종결 없는 begin → regions 0개. exit 순서 결함(수정 전)에서는 이 입력이
  // "no docs:sync markers found"로 위장해 드리프트를 숨기고 통과했다.
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(
    join(root, 'docs/a.md'),
    ['<!-- docs:sync:begin gen/types.ts -->', '', '<!-- prettier-ignore -->', '```ts', 'x'].join(
      '\n',
    ),
  );
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.equal(report.regions.length, 0);
  assert.ok(report.failures.length > 0);
});

void test('CRLF 체크아웃 문서도 정상 파싱해 통과한다', () => {
  const body = ['export type A = number;', 'export const x = 1;'];
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  // CRLF 문서 + LF 참조 파일 — git autocrlf 체크아웃 형태.
  writeFileSync(
    join(root, 'docs/a.md'),
    `${region('gen/types.ts', body)}\n`.replace(/\n/g, '\r\n'),
  );
  mkdirSync(join(root, 'gen'));
  writeFileSync(join(root, 'gen/types.ts'), `${GENERATED_HEADER}${body.join('\n')}\n`);
  const report = verifyDocs(root);
  assert.equal(report.ok, true, JSON.stringify(report.failures));
  assert.equal(report.regions.length, 1);
});

void test('begin 다음 빈 줄이 없으면 구조 위반으로 실패한다', () => {
  const broken = [
    '<!-- docs:sync:begin gen/types.ts -->',
    '<!-- prettier-ignore -->',
    '```ts',
    'x',
    '```',
    '',
    '<!-- docs:sync:end -->',
  ].join('\n');
  const root = fixture('docs/a.md', broken, 'gen/types.ts', `${GENERATED_HEADER}x\n`);
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.match(report.failures[0].message, /빈 줄/);
});

void test('여는 코드 펜스가 없으면 구조 위반으로 실패한다', () => {
  const broken = [
    '<!-- docs:sync:begin gen/types.ts -->',
    '',
    '<!-- prettier-ignore -->',
    '    indented code block, not a fence',
    '```',
    '',
    '<!-- docs:sync:end -->',
  ].join('\n');
  const root = fixture('docs/a.md', broken, 'gen/types.ts', `${GENERATED_HEADER}x\n`);
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.match(report.failures[0].message, /펜스/);
});

void test('참조 경로가 비면 실패한다', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(
    join(root, 'docs/a.md'),
    '<!-- docs:sync:begin -->\n\n<!-- prettier-ignore -->\n```ts\nx\n```\n\n<!-- docs:sync:end -->\n',
  );
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  assert.match(report.failures[0].message, /참조 경로가 없다/);
});

void test('end 마커 뒤 공백이 붙어도 마커로 인식한다 (CRLF/공백 내성의 일환)', () => {
  // 종결은 되지만 정합 영역이 아닌 입력 — regions에 들어가 구조 검증을 받는다.
  const body = ['x'];
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(
    join(root, 'docs/a.md'),
    `${region('gen/types.ts', body)} \n`, // end 마커 줄 끝 공백 1개
  );
  mkdirSync(join(root, 'gen'));
  writeFileSync(join(root, 'gen/types.ts'), `${GENERATED_HEADER}x\n`);
  const report = verifyDocs(root);
  assert.equal(report.ok, true, JSON.stringify(report.failures));
});

void test('begin 마커 뒤 공백이 붙어도 경로 추출이 깨지지 않는다 (end trimEnd와 대칭)', () => {
  const body = ['x'];
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(
    join(root, 'docs/a.md'),
    `${region('gen/types.ts', body).replace('-->', '--> ')}\n`, // begin 줄 끝 공백 1개
  );
  mkdirSync(join(root, 'gen'));
  writeFileSync(join(root, 'gen/types.ts'), `${GENERATED_HEADER}x\n`);
  const report = verifyDocs(root);
  assert.equal(report.ok, true, JSON.stringify(report.failures));
  // 변수 타입 지정으로 any 요소 접근을 고정한다(단언 대신).
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- .mjs 추론 any 요소의 구조 고정
  const firstRegion: { path: string } | undefined = report.regions[0];
  assert.equal(firstRegion?.path, 'gen/types.ts'); // `gen/types.ts -->` 같은 쓰레기 경로 아님
});

void test('CLI: 종결 없는 begin은 실제 프로세스 exit 1과 begin 진단을 낸다 (fail-open 변이 방어)', () => {
  // verifyDocs 불변식만으론 run()의 exit 해석(수정 전 regions-first 순서)을 못 잡는다.
  // 실제 프로세스를 띄워 exit 코드 자체를 고정한다 — 결함 순서로 되돌리는 변이를 잡는다.
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(
    join(root, 'docs/a.md'),
    ['<!-- docs:sync:begin gen/types.ts -->', '', '<!-- prettier-ignore -->', '```ts', 'x'].join(
      '\n',
    ),
  );
  const r = spawnSync(process.execPath, [gatePath], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 1, `stderr: ${r.stderr}`);
  assert.match(r.stderr, /docs:sync:begin/);
  assert.doesNotMatch(r.stdout, /no docs:sync markers found/);
});

void test('CLI: 마커 0개 문서는 exit 0으로 통과하되 명시적 상태 메시지를 낸다 (점진 채택)', () => {
  // 결정 고정: 마커 0 허용은 점진 채택 정책 — fail 전환하지 않는다. exit 0과
  // 안내 문구를 함께 고정해, fail 전환 변이가 들어오면 이 테스트가 깨진다.
  // "조용한 통과"가 아니라 게이트가 docs를 봤다는 증거를 stdout에 남긴다.
  // 미러 게이트(A8)가 스코프 내 쌍을 요구하므로 fixture도 en/ko 쌍으로 만든다.
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs/plain.md'), '# 그냥 문서\n');
  writeFileSync(join(root, 'docs/plain.ko.md'), '# 그냥 문서\n');
  const r = spawnSync(process.execPath, [gatePath], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  assert.match(r.stdout, /no docs:sync markers found/);
  assert.match(r.stdout, /마커 0이 의도인지 확인하세요/);
  assert.match(r.stdout, /mirror 완전성 2개 문서 검사/);
});

// ── ko 미러 완전성 (A8) ─────────────────────────────────────────────────────

void test('미러가 있는 문서 쌍은 통과하고 스코프 문서 수를 보고한다', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs/guide.md'), '# Guide\n');
  writeFileSync(join(root, 'docs/guide.ko.md'), '# 가이드\n');
  const report = verifyMirrors(root);
  assert.equal(report.ok, true, JSON.stringify(report.failures));
  assert.equal(report.checked, 2);
});

void test('영문 원본만 있으면 한국어 미러 누락으로 실패하고 .ko.md 경로와 생성 힌트를 이름으로 보고한다', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs/guide.md'), '# Guide\n');
  const report = verifyMirrors(root);
  assert.equal(report.ok, false);
  assert.equal(report.failures.length, 1);
  const f = report.failures[0];
  assert.match(f.message, /docs\/guide\.md/);
  assert.match(f.message, /docs\/guide\.ko\.md/);
  assert.match(f.message, /한국어 미러가 없다/);
  assert.match(f.message, /번역/); // 해소 힌트: 미러를 만들라는 안내
});

void test('한국어 미러만 있으면 영문 원본 누락으로 실패한다 (양방향 검사)', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs/guide.ko.md'), '# 가이드\n');
  const report = verifyMirrors(root);
  assert.equal(report.ok, false);
  assert.match(report.failures[0].message, /docs\/guide\.ko\.md/);
  assert.match(report.failures[0].message, /영문 원본이 없다/);
});

void test('스코프 하위 디렉터리(extending/internal/adr)도 쌍을 강제한다', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs/adr'), { recursive: true });
  writeFileSync(join(root, 'docs/adr/0001-decision.md'), '# ADR 1\n');
  writeFileSync(join(root, 'docs/adr/0001-decision.ko.md'), '# ADR 1\n');
  mkdirSync(join(root, 'docs/extending'), { recursive: true });
  writeFileSync(join(root, 'docs/extending/host.md'), '# Host\n');
  const report = verifyMirrors(root);
  assert.equal(report.ok, false);
  assert.equal(report.failures.length, 1);
  assert.match(report.failures[0].message, /docs\/extending\/host\.md/);
  assert.match(report.failures[0].message, /한국어 미러가 없다/);
});

void test('스코프 밖 디렉터리(research/plans/specs/prs/migrations/superpowers)는 단일 언어를 허용한다', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs/research'), { recursive: true });
  mkdirSync(join(root, 'docs/plans'), { recursive: true });
  writeFileSync(join(root, 'docs/research/2026-01-01-note.md'), '# note\n');
  writeFileSync(join(root, 'docs/plans/roadmap.md'), '# roadmap\n');
  const report = verifyMirrors(root);
  assert.equal(report.ok, true, JSON.stringify(report.failures));
  // 스코프 문서 수에 세지 않는다 — 어디가 스코프인지 수로 고정.
  assert.equal(report.checked, 0);
});

void test('allowlist에 있던 미완결 문서는 베이스라인 예외로 통과한다', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs/legacy.md'), '# legacy\n');
  const report = verifyMirrors(root, { allowlist: ['legacy.md'] });
  assert.equal(report.ok, true, JSON.stringify(report.failures));
});

void test('미러 스코프는 최상위 + 고정 하위 디렉터리 1단계다 (중첩 재귀 아님)', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs/adr'), { recursive: true });
  mkdirSync(join(root, 'docs/adr/nested'), { recursive: true });
  writeFileSync(join(root, 'docs/top.md'), '# t\n');
  writeFileSync(join(root, 'docs/top.ko.md'), '# t\n');
  writeFileSync(join(root, 'docs/adr/0001-x.md'), '# x\n');
  writeFileSync(join(root, 'docs/adr/0001-x.ko.md'), '# x\n');
  // 중첩 디렉터리 문서는 스코프 밖 — 세지 않는다. 경로는 docs 루트 기준(collectDocs와 같은 관례).
  writeFileSync(join(root, 'docs/adr/nested/inner.md'), '# inner\n');
  assert.deepEqual(collectMirrorDocs(root), [
    'adr/0001-x.ko.md',
    'adr/0001-x.md',
    'top.ko.md',
    'top.md',
  ]);
  const report = verifyMirrors(root);
  assert.equal(report.ok, true, JSON.stringify(report.failures));
  assert.equal(report.checked, 4);
});

void test('안전 계약 근거는 디렉터리와 줄 번호가 붙은 파일을 허용한다', () => {
  const root = fixture(
    'docs/safety-contract.md',
    '`examples/probe` `examples/probe/main.ts:2` `examples/probe/main.ts:3-5` `examples/probe/main.ts:67,103` `examples/probe/main.ts:4-6,122-125` `examples/probe/main.ts:569+`',
    'examples/probe/main.ts',
    '',
    'docs/safety-contract.ko.md',
    '',
  );
  assert.deepEqual(verifyEvidencePaths(root).failures, []);
});

void test('한국어 안전 계약에서 사라진 근거 하나를 줄 번호와 함께 보고한다', () => {
  const root = fixture(
    'docs/safety-contract.ko.md',
    '# 계약\n`crates/gone.rs:3-8`',
    'docs/safety-contract.md',
    '',
  );
  const { failures } = verifyEvidencePaths(root);
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, /docs\/safety-contract\.ko\.md:2 — .*crates\/gone\.rs$/);
  assert.equal(spawnSync(process.execPath, [gatePath], { cwd: root }).status, 1);
});

void test('이전 패키지 import 하나를 실행 예제의 파일·줄과 함께 보고한다', () => {
  const root = fixture(
    'docs/guide.md',
    "# Guide\nimport { x } from '@unikit-bridge/node';",
    'docs/guide.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, /docs\/guide\.md:2 — .*@unikit-bridge\/node$/);
  assert.equal(spawnSync(process.execPath, [gatePath], { cwd: root }).status, 1);
});

void test('산문, 하위 경로 import, 마이그레이션 문서는 실행 참조로 세지 않는다', () => {
  const root = fixture(
    'README.md',
    "Replaced `@unikit-bridge/node`.\nimport '@unikit-bridge/react/subpath';",
    'docs/migrations/v1.md',
    "import '@unikit-bridge/node';",
  );
  assert.deepEqual(verifyExecutablePackageRefs(root).failures, []);
});

void test('설치·실행 명령의 명령행 형태 전부를 잡고 산문만 남긴다', () => {
  const root = fixture(
    'docs/commands.md',
    [
      '```sh',
      'bun i -g @unikit-bridge/cli@0.12.0',
      'bunx --bun @unikit-bridge/cli diff',
      'npm install \\',
      '  @unikit-bridge/node',
      'yarn add @unikit-bridge/types',
      'npx @unikit-bridge/cli@0.12.0 doctor',
      '```',
      'Previously npm install was needed for @unikit-bridge/node users.',
      'Run `pnpm add @unikit-bridge/bun` to install.',
    ].join('\n'),
    'docs/commands.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    [
      'docs/commands.md:2 @unikit-bridge/cli',
      'docs/commands.md:3 @unikit-bridge/cli',
      'docs/commands.md:5 @unikit-bridge/node',
      'docs/commands.md:6 @unikit-bridge/types',
      'docs/commands.md:7 @unikit-bridge/cli',
      'docs/commands.md:10 @unikit-bridge/bun',
    ],
  );
});

void test('부수효과 import와 세미콜론 뒤 인자를 잡고 산문 from·셸 주석은 놓친다', () => {
  const root = fixture(
    'docs/demo.md',
    [
      'import "@unikit-bridge/node";',
      'npm install @unikit-bridge/node; npm test',
      'We migrated from "@unikit-bridge/node" last year.',
      'npm install @unikit-bridge/rustra # replaces @unikit-bridge/node',
    ].join('\n'),
    'docs/demo.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    ['docs/demo.md:1 @unikit-bridge/node', 'docs/demo.md:2 @unikit-bridge/node'],
  );
});

void test('세미콜론 없는 여러 줄 import는 따라가되 빈 줄 뒤 산문 from은 경계로 삼는다', () => {
  const root = fixture(
    'docs/multi.md',
    [
      'import {',
      '  x,',
      "} from '@unikit-bridge/node'",
      '',
      'We migrated from "@unikit-bridge/types" last year.',
    ].join('\n'),
    'docs/multi.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    ['docs/multi.md:3 @unikit-bridge/node'],
  );
});

void test('펜스 안 여러 줄 import, 인라인 import는 잡고 산문 import 문장은 놓친다', () => {
  const root = fixture(
    'docs/blocks.md',
    [
      '```ts',
      'import {',
      '  x,',
      "} from '@unikit-bridge/node'",
      '',
      "import { y } from './local'",
      '```',
      '',
      'We used to import helpers from "@unikit-bridge/bun" last year.',
      '`import "@unikit-bridge/types"`',
      'Run `const x = require("@unikit-bridge/cli")` locally.',
    ].join('\n'),
    'docs/blocks.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    [
      'docs/blocks.md:4 @unikit-bridge/node',
      'docs/blocks.md:10 @unikit-bridge/types',
      'docs/blocks.md:11 @unikit-bridge/cli',
    ],
  );
});

void test('따옴표 안 #, 로컬 경로, 셸 주석 안 import를 구분한다', () => {
  const root = fixture(
    'docs/quotes.md',
    [
      '```sh',
      'npm install "./tools #1" @unikit-bridge/node',
      'npm install @unikit-bridge/rustra # previously: import "@unikit-bridge/node";',
      'npm install "./dir/@unikit-bridge/node"',
      'yarn add @unikit-bridge/types && yarn build',
      '```',
    ].join('\n'),
    'docs/quotes.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    ['docs/quotes.md:2 @unikit-bridge/node', 'docs/quotes.md:5 @unikit-bridge/types'],
  );
});

void test('미완 import 절 추적, 셸 펜스 안 백틱, 이스케이프 따옴표, 인용 경로 공백을 구분한다', () => {
  const root = fixture(
    'docs/edge.md',
    [
      'import "./setup.js"',
      'import "@unikit-bridge/node"',
      '',
      'import { x } from "./local"',
      'We migrated from "@unikit-bridge/types" last year.',
      '',
      '```bash',
      '# previously: `import "@unikit-bridge/bun"`',
      'npm install "./a\\" #1" @unikit-bridge/cli',
      'npm install "./vendor @unikit-bridge/react"',
      '```',
    ].join('\n'),
    'docs/edge.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    ['docs/edge.md:2 @unikit-bridge/node', 'docs/edge.md:9 @unikit-bridge/cli'],
  );
});

void test('셸 명령 경계, JS 주석, 완결된 부수효과 import 뒤 산문을 구분한다', () => {
  const root = fixture(
    'docs/edges.md',
    [
      '```sh',
      'cd examples/calculator && bun add @unikit-bridge/node',
      'npm install @unikit-bridge/rustra && echo "@unikit-bridge/node"',
      '```',
      '',
      '```ts',
      '// Previously: import { createClient } from "@unikit-bridge/types";',
      "import { createClient } from '@unikit-bridge/rustra/node';",
      '/* import "@unikit-bridge/bun"; */',
      '```',
      '',
      'import "./setup.js"',
      'We migrated from "@unikit-bridge/bun" last year.',
    ].join('\n'),
    'docs/edges.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    ['docs/edges.md:2 @unikit-bridge/node'],
  );
});

void test('인라인 cd 체인, 주석 뒤 import 줄번호, 연속 설치 한 번, 주석 백슬래시를 구분한다', () => {
  const root = fixture(
    'docs/edges.md',
    [
      'Run `cd examples/calculator && bun add @unikit-bridge/node` first.',
      '',
      '```ts',
      '// Set up the adapter first.',
      'import "@unikit-bridge/types";',
      '```',
      '',
      '```sh',
      'npm install @unikit-bridge/node \\',
      '  @unikit-bridge/rustra',
      '```',
      '',
      '```sh',
      '# npm install \\',
      'bun add @unikit-bridge/node',
      '```',
    ].join('\n'),
    'docs/edges.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    [
      'docs/edges.md:1 @unikit-bridge/node',
      'docs/edges.md:5 @unikit-bridge/types',
      'docs/edges.md:9 @unikit-bridge/node',
      'docs/edges.md:15 @unikit-bridge/node',
    ],
  );
});

void test('여러 줄 연속 인자의 줄 귀속, 인라인 중복 스캔 방지, 인라인 주석 제거 일관성', () => {
  const root = fixture(
    'docs/edges.md',
    [
      '```sh',
      'npm install \\',
      '  @unikit-bridge/node \\',
      '  @unikit-bridge/types',
      '```',
      '',
      'Run `cd examples/calculator && bun add @unikit-bridge/node && bun test`.',
      'Run `npm install @unikit-bridge/rustra # replaces @unikit-bridge/node`.',
    ].join('\n'),
    'docs/edges.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    [
      'docs/edges.md:3 @unikit-bridge/node',
      'docs/edges.md:4 @unikit-bridge/types',
      'docs/edges.md:7 @unikit-bridge/node',
    ],
  );
});

void test('YAML run 단계, 줄바꿈된 인라인 명령, 인라인 셸 주석 안 import를 구분한다', () => {
  const root = fixture(
    'docs/edges.md',
    [
      '```yaml',
      '- run: bun install -g @unikit-bridge/cli # or: bun add -d @unikit-bridge/rustra',
      '```',
      '',
      '- Install with `bun add',
      '  @unikit-bridge/node`.',
      '',
      'Run `npm install @unikit-bridge/rustra # previously: import "@unikit-bridge/types"()`.',
    ].join('\n'),
    'docs/edges.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    ['docs/edges.md:2 @unikit-bridge/cli', 'docs/edges.md:6 @unikit-bridge/node'],
  );
});

void test('bun -e 인자의 JS만 import 로 스캔하고 일반 따옴표 인자는 놓친다', () => {
  const root = fixture(
    'docs/edges.md',
    [
      '```bash',
      `bun -e "import * as n from '@unikit-bridge/rustra/node'; console.log(Object.keys(n))"`,
      `bun -e "import * as n from '@unikit-bridge/node'; console.log(Object.keys(n))"`,
      `echo "import '@unikit-bridge/types'"`,
      `node --eval "import '@unikit-bridge/bun'"`,
      '```',
      "Run `echo \"import '@unikit-bridge/types'\"` and `createEngine('@unikit-bridge/react')`.",
    ].join('\n'),
    'docs/edges.ko.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.deepEqual(
    failures.map((entry) => entry.message.replace(/ — 실행 예제가 이전 패키지를 사용한다: /, ' ')),
    ['docs/edges.md:3 @unikit-bridge/node', 'docs/edges.md:5 @unikit-bridge/bun'],
  );
});

void test('주석이 든 중괄호와 큰따옴표 import, extending 가이드도 실행 참조로 센다', () => {
  const root = fixture(
    'docs/extending/setup.md',
    'import { /* alias */ value } from "@unikit-bridge/types";',
    'docs/extending/setup.ko.md',
    "import type { EngineClient } from '@unikit-bridge/rustra/types';",
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, /docs\/extending\/setup\.md:1 — .*@unikit-bridge\/types$/);
});

void test('안전 계약 문서가 없으면 실패하고 공백이 든 근거 경로도 존재해야 한다', () => {
  const absent = fixture('docs/other.md', '', 'docs/other.ko.md', '');
  assert.deepEqual(verifyEvidencePaths(absent).failures, []);
  const lone = fixture('docs/safety-contract.md', '', 'docs/other.ko.md', '');
  assert.deepEqual(
    verifyEvidencePaths(lone).failures.map((entry) => entry.message),
    ['docs/safety-contract.ko.md — 안전 계약 문서의 짝이 없다'],
  );
  const spaced = fixture(
    'docs/safety-contract.md',
    '`examples/bridge demo/missing.ts:4-6` `examples/bridge`',
    'docs/safety-contract.ko.md',
    '',
    'examples/bridge',
    '',
  );
  const { failures } = verifyEvidencePaths(spaced);
  assert.equal(failures.length, 1);
  assert.match(
    failures[0].message,
    /safety-contract\.md:1 — 근거 경로가 없다: examples\/bridge demo\/missing\.ts$/,
  );
});

void test('README 미러의 정적·동적 로드와 설치·실행 명령에서 패키지마다 보고한다', () => {
  const root = fixture(
    'README.ko.md',
    [
      "import {\n  x,\n} from '@unikit-bridge/node';",
      "require('@unikit-bridge/react'); import('@unikit-bridge/bun');",
      'bun add -D @unikit-bridge/types @unikit-bridge/devtools@latest',
      'npm i @unikit-bridge/testing',
      'npm install @unikit-bridge/react-native',
      'bun install @unikit-bridge/tauri',
      'bunx --bun @unikit-bridge/cli@latest',
    ].join('\n'),
    'docs/a.md',
    '',
  );
  const { failures } = verifyExecutablePackageRefs(root);
  assert.equal(failures.length, 9);
  assert.match(failures[0].message, /README\.ko\.md:3/);
});

void test('CLI: 미러 누락은 실제 프로세스 exit 1과 한국어 진단을 낸다 (마커와 무관한 독립 게이트)', () => {
  const root = makeTmp();
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs/plain.md'), '# plain\n');
  const r = spawnSync(process.execPath, [gatePath], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 1, `stdout: ${r.stdout}`);
  assert.match(r.stderr, /한국어 미러가 없다/);
  assert.match(r.stderr, /plain\.ko\.md/);
});

void test('stripGeneratedHeader — 본문 첫 줄이 우연히 // ──로 시작해도 규약대로 strip한다 (트레이드오프 수용)', () => {
  // 결정 고정: 과잉 strip 가능성은 수용된 트레이드오프다. strip 동작을 바꿔
  // "우연한 헤더"를 구하려는 변이는 이 테스트가 잡는다. 회피 관례는 코드가
  // 아니라 docs:sync 대상 파일 선택으로 한다 — 첫 줄이 `// ──`인 파일은
  // 대상으로 쓰지 않는다.
  const accidental = ['// ── looks like a header but is the body', 'export const x = 1;'];
  assert.deepEqual(stripGeneratedHeader(`${accidental.join('\n')}\n`), ['export const x = 1;']);
});

// ── 무테스트 failure 분기 2건 (nested-begin / fence→end 간격) ────────────────

void test('열린 region 안에서 begin이 재등장하면(nested-begin) 실패한다', () => {
  // verifyDocs 의 open-region 분기 — "새 begin이 이전 begin 종료 전에 나왔다".
  // 첫 region 은 정합 규약을 갖추되 end 전에 두 번째 begin 이 끼어든 형태다.
  const broken = [
    '<!-- docs:sync:begin gen/types.ts -->',
    '',
    '<!-- prettier-ignore -->',
    '```ts',
    'x',
    '<!-- docs:sync:begin gen/other.ts -->',
    '```',
    '',
    '<!-- docs:sync:end -->',
  ].join('\n');
  const root = fixture('docs/a.md', broken, 'gen/types.ts', `${GENERATED_HEADER}x\n`);
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  const f = report.failures.find((failure) => /종료 전에 나왔다/.test(failure.message));
  assert.ok(f, `nested-begin 진단이 없다: ${JSON.stringify(report.failures)}`);
  assert.match(f.message, /docs\/a\.md/);
  // 진단은 문서 위치와 방해된 이전 begin(경로+줄)을 이름으로 꼽는다.
  assert.match(f.message, /gen\/types\.ts/);
  assert.match(f.message, /1줄/);
});

void test('닫는 펜스와 end 마커 사이가 빈 줄 하나가 아니면 실패한다 (fence→end 간격 위반)', () => {
  // verifyRegion 의 펜스~end 간격 분기 — 규약은 "닫는 펜스 다음 빈 줄 하나,
  // 그 다음 end 마커". 본문이 정확히 일치해도 구조 위반이면 fail 해야 한다.
  const body = ['x'];
  const broken = [
    '<!-- docs:sync:begin gen/types.ts -->',
    '',
    '<!-- prettier-ignore -->',
    '```ts',
    ...body,
    '```',
    '<!-- docs:sync:end -->', // 빈 줄 없이 바로 붙음
  ].join('\n');
  const root = fixture('docs/a.md', broken, 'gen/types.ts', `${GENERATED_HEADER}x\n`);
  const report = verifyDocs(root);
  assert.equal(report.ok, false);
  const f = report.failures.find((failure) => /빈 줄 하나여야 한다/.test(failure.message));
  assert.ok(f, `간격 위반 진단이 없다: ${JSON.stringify(report.failures)}`);
  assert.match(f.message, /docs\/a\.md/);
});
