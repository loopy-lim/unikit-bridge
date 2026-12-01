#!/usr/bin/env node
/**
 * docs 동기화 게이트 — 문서의 `docs:sync` 마커 영역이 참조 파일(생성물)과
 * byte-for-byte로 일치하는지 검증한다. 문서에 붙여 넣은 생성 코드 샘플이
 * 현실과 갈라지는 반복 패턴을 게이트로 종결한다. 산문이 아니라 게이트로 계약한다.
 *
 * 마커 규약(계약):
 *   <!-- docs:sync:begin <repo-relative path> -->
 *   (빈 줄)
 *   <!-- prettier-ignore -->
 *   ```<lang>
 *   (참조 파일 본문 — 생성물의 자기서술 헤더 주석 블록은 제외)
 *   ```
 *   (빈 줄)
 *   <!-- docs:sync:end -->
 *
 * - 참조 파일 첫 주석 블록(`// ── unikit generated ──`로 시작해 `//`만 쓰는 줄에서
 *   끝나는 블록)은 strip한 뒤 비교한다. 헤더가 없으면 전체를 비교한다.
 * - 마커 없는 문서는 통과한다(점진 채택).
 * - docs/plans/는 제외한다(로드맵 문서가 마커 문법 자체를 인용한다).
 *
 * 미러 완전성(A8): 스코프 내 문서는 en/ko 쌍이어야 한다 — `X.md`에는 `X.ko.md`가,
 * `X.ko.md`에는 `X.md`가 있어야 한다. 스코프는 docs/ 최상위 + 현재 쌍이 유지되는
 * 하위 디렉터리(extending/internal/adr)로, research/plans/specs/prs/migrations/
 * superpowers 는 단일 언어·역사 문서를 허용하기 위해 스코프 밖이다. 현재 스코프 내
 * 전 문서가 쌍을 갖추고 있어 예외 허용목록(`MIRROR_ALLOWLIST`)은 비어 있다 —
 * 게이트가 강제하는 것은 "새로 생기는 미완결 문서 없음"이다.
 *
 * fail-closed: 구조 위반·드리프트·누락은 전부 모아 한 번에 보고하고 1로 끝난다.
 * `root`(저장소 루트)를 주입받아 로직은 저장소 docs 없이 테스트 가능(docs-gate.test.ts).
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BEGIN = '<!-- docs:sync:begin ';
const END_MARKER = '<!-- docs:sync:end -->';
const PRETTIER_IGNORE = '<!-- prettier-ignore -->';

/** docs 밑의 모든 .md를 재귀 수집 — docs/plans/ 제외(마커 문법 자체를 인용하므로). */
export function collectDocs(root) {
  const items = [];
  const walk = (rel) => {
    const dir = join(root, rel);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        // plans/ 제외 — 마커 문법 자체를 인용하는 계획 문서(깊이 무관,
        // docs/dev/plans/ 로 이동해도 같다).
        if (entry.name === 'plans') continue;
        walk(childRel);
      } else if (entry.name.endsWith('.md')) {
        items.push(childRel);
      }
    }
  };
  walk('');
  return items.sort();
}

/**
 * 생성물의 자기서술 헤더 주석 블록을 제거한 본문 줄들을 돌려준다.
 *
 * 스코프(휴리스틱의 정확한 동작): 고정 "8행" 규칙이 아니라 — 선행 빈 줄을
 * 건너뛴 뒤 첫 줄이 `// ──`로 시작하면, `//` 프리픽스 줄만 쓰는 첫 줄(포함
 *하지 않음)까지와 그 직후 빈 줄 하나를 소비한다. 즉 헤더 행 수가 달라도
 * (`// ──` 줄과 본문 사이가 `//`만 쓰는 블록이면) strip 된다. 헤더로 판정되지
 * 않으면 원문 전체(선행 빈 줄 포함)가 비교 대상.
 *
 * 과잉 strip 가능성은 알려진 트레이드오프로 **수용한다** — 마커 본문은 생성물
 * 기준 byte-for-byte가 계약이며, 본문 첫 줄이 우연히 `// ──`로 시작하는 파일은
 * docs:sync 대상으로 쓰지 않는 관례로 회피한다(결정 고정 — docs-gate.test.ts 참고).
 */
export function stripGeneratedHeader(text) {
  const lines = text.split('\n');
  // 파일 끝 개행이 만든 마지막 빈 조각 하나만 제거한다 — 그 이상의 빈 줄은 본문의 일부로
  // 취급해 doc 쪽과 대조된다(byte-for-byte 계약).
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  if (i < lines.length && lines[i].trimStart().startsWith('// ──')) {
    i++;
    while (i < lines.length && lines[i].trimStart().startsWith('//')) i++;
    // 헤더 직후의 빈 줄 하나는 소비한다 — docs 쪽 fenced body에는 없는 줄이다.
    if (i < lines.length && lines[i].trim() === '') i++;
    return lines.slice(i);
  }
  return lines; // 헤더가 아니면 원문 전체(선행 빈 줄 포함)가 비교 대상
}

/** 마커 쌍 검증 결과. ok=false면 failures에 사람이 읽는 메시지가 쌓인다. */
export function verifyDocs(root, { docsDir = 'docs' } = {}) {
  const failures = [];
  const regions = [];
  const docs = collectDocs(join(root, docsDir)).map((rel) => join(docsDir, rel));

  for (const rel of docs) {
    const docPath = join(root, rel);
    // CRLF 체크아웃에서도 마커/펜스 매칭이 깨지지 않아야 한다(\r가 end 마커 매칭과
    // begin 경로 추출을 망가뜨린다). 참조 파일은 정규화하지 않는다 — byte 정합 계약.
    const lines = readFileSync(docPath, 'utf8').split(/\r?\n/);
    let open = null; // { path, line }

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      const lineNo = idx + 1;

      if (line.startsWith(BEGIN)) {
        if (open) {
          failures.push({
            message: `${rel}:${lineNo} — 새 docs:sync:begin이 이전 begin(${open.line}줄, ${open.path}) 종료 전에 나왔다`,
          });
        }
        // `-->` 뒤 눈에 보이지 않는 공백도 허용한다 — 미허용 시 `f.ts -->` 같은
        // 존재하지 않는 경로 진단이 나온다(end 마커 trimEnd와 대칭).
        const rest = line.slice(BEGIN.length).trim();
        const path = rest.endsWith('-->') ? rest.slice(0, -3).trimEnd() : rest;
        if (path === '') {
          failures.push({ message: `${rel}:${lineNo} — docs:sync:begin에 참조 경로가 없다` });
          open = null;
        } else {
          open = { path, line: lineNo };
        }
        continue;
      }

      // end 마커 뒤 눈에 보이지 않는 공백도 마커로 인식한다 — 미인식 시 "end 없는 begin"
      // 오진이 나오고(쓰레기 진단), 본문 byte 정합 계약과는 무관한 구조 스캐폴딩이므로.
      if (line.trimEnd() === END_MARKER) {
        if (!open) {
          failures.push({
            message: `${rel}:${lineNo} — 대응하는 docs:sync:begin 없는 docs:sync:end`,
          });
          continue;
        }
        verifyRegion(root, rel, lines, open, lineNo, failures, regions);
        open = null;
      }
    }
    if (open) {
      failures.push({
        message: `${rel}:${open.line} — 닫는 docs:sync:end 없는 docs:sync:begin(${open.path})`,
      });
    }
  }

  return { ok: failures.length === 0, failures, regions };
}

/** begin..end 사이 구조를 검증하고 참조 파일과 byte-for-byte 비교한다. */
function verifyRegion(root, rel, lines, open, endLine, failures, regions) {
  const beginLine = open.line;
  regions.push({ doc: rel, path: open.path, line: beginLine });

  // 규약: begin 다음 빈 줄, prettier-ignore, 여는 펜스.
  const empty1 = beginLine; // 1-based → lines[beginLine]은 begin 바로 다음 줄
  const ignoreLine = beginLine + 1;
  const fenceLine = beginLine + 2;
  if (lines[empty1]?.trim() !== '') {
    failures.push({
      message: `${rel}:${empty1 + 1} — begin 마커 다음 빈 줄이어야 한다 (규약 위반)`,
    });
    return;
  }
  if (lines[ignoreLine] !== PRETTIER_IGNORE) {
    failures.push({
      message: `${rel}:${ignoreLine + 1} — ${PRETTIER_IGNORE} 줄이어야 한다 (규약 위반)`,
    });
    return;
  }
  if (!/^```/.test(lines[fenceLine] ?? '')) {
    failures.push({
      message: `${rel}:${fenceLine + 1} — 코드 펜스(` + '```' + `)로 열어야 한다 (규약 위반)`,
    });
    return;
  }

  // 닫는 펜스를 찾는다: 행 시작의 ``` (뒤 공백 허용).
  let closeIdx = -1;
  for (let i = fenceLine + 1; i < endLine - 1; i++) {
    if (/^```\s*$/.test(lines[i])) {
      closeIdx = i;
      break;
    }
  }
  if (closeIdx === -1) {
    failures.push({
      message: `${rel}:${beginLine} — ${open.path}: end 마커 전에 닫는 코드 펜스가 없다 (규약 위반)`,
    });
    return;
  }
  // 펜스와 end 마커 사이 빈 줄 하나.
  if (lines[closeIdx + 1]?.trim() !== '' || closeIdx + 2 !== endLine - 1) {
    failures.push({
      message: `${rel}:${closeIdx + 2} — 닫는 펜스와 end 마커 사이는 빈 줄 하나여야 한다 (규약 위반)`,
    });
    return;
  }

  // 참조 파일 비교 — byte-for-byte(줄 끝 공백 포함), 줄 수열 정확 일치.
  const refPath = resolve(root, open.path);
  let refLines;
  try {
    refLines = stripGeneratedHeader(readFileSync(refPath, 'utf8'));
  } catch {
    failures.push({
      message: `${rel}:${beginLine} — 참조 파일을 찾을 수 없다: ${open.path} (생성 후 커밋했는지 확인)`,
    });
    return;
  }

  const docBody = lines.slice(fenceLine + 1, closeIdx);
  for (let i = 0; i < Math.max(docBody.length, refLines.length); i++) {
    const d = docBody[i];
    const r = refLines[i];
    if (d !== r) {
      const show = (s) => (s === undefined ? '<끝>' : JSON.stringify(s));
      failures.push({
        message: `${rel}:${beginLine} — ${open.path}: line ${i + 1} differs — doc: ${show(d)} vs file: ${show(r)}`,
      });
      return;
    }
  }
  // 여기 도달하면 일치. (docBody.length === refLines.length는 루프가 보장)
}

// ── ko 미러 완전성 (A8) ─────────────────────────────────────────────────────

/**
 * 미러 검사 스코프 — docs/ 최상위에 더해 en/ko 쌍이 현재 유지되는 하위 디렉터리.
 * research/plans/specs/prs/migrations/superpowers 는 단일 언어·역사 문서를 허용하는
 * 정책으로 스코프 밖이다. 새 하위 디렉터리를 스코프에 넣을 조건은 "그 디렉터리의
 * 모든 문서가 쌍을 갖출 때"다 — 미완결 상태로 넣으면 베이스라인이 오염된다.
 */
const MIRROR_SCOPE_SUBDIRS = ['extending', 'internal', 'adr'];

/**
 * 미완결 문서의 명시적 예외(베이스라인) — docs 루트 기준 상대 경로('extending/x.md').
 * 현재 스코프 내 전 문서가 쌍을 갖추고 있어 **비어 있다**. 신규 갭은 허용목록이 아니라
 * 미러를 만들어 해소한다 — 허용목록은 역사적 예외를 기록하는 자리일 뿐이다.
 */
const MIRROR_ALLOWLIST = [];

/** 미러 스코프(최상위 + 스코프 하위 디렉터리)의 모든 .md를 docs 루트 기준 상대 경로로 수집. */
export function collectMirrorDocs(root, { docsDir = 'docs' } = {}) {
  const items = [];
  const scan = (rel) => {
    const dir = join(root, docsDir, rel);
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      // 스코프 하위 디렉터리는 저장소마다 존재하지 않을 수 있다(임시 fixture 등) —
      // 없는 디렉터리는 검사 대상 0으로 취급한다.
      return;
    }
    for (const entry of entries) {
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) continue; // 스코프 하위는 1단계만 — 중첩 디렉터리는 스코프 밖
      if (entry.name.endsWith('.md')) items.push(childRel);
    }
  };
  scan('');
  for (const sub of MIRROR_SCOPE_SUBDIRS) scan(sub);
  return items.sort();
}

/** `.md` ↔ `.ko.md` 쌍 경로. */
function mirrorTwin(rel) {
  return rel.endsWith('.ko.md')
    ? rel.slice(0, -'.ko.md'.length) + '.md'
    : rel.slice(0, -'.md'.length) + '.ko.md';
}

/**
 * 미러 완전성 검사 — 스코프 내 모든 문서가 쌍을 갖는지(양방향). `MIRROR_ALLOWLIST`에
 * 있는 경로는 건너뛴다(베이스라인 예외). ok=false면 failures에 한국어 진단이 쌓인다.
 */
export function verifyMirrors(root, { docsDir = 'docs', allowlist = MIRROR_ALLOWLIST } = {}) {
  const failures = [];
  const docs = collectMirrorDocs(root, { docsDir });
  const seen = new Set(docs);
  const allowed = new Set(allowlist);

  for (const rel of docs) {
    if (allowed.has(rel)) continue;
    const twin = mirrorTwin(rel);
    if (seen.has(twin)) continue;
    const message = rel.endsWith('.ko.md')
      ? `${docsDir}/${rel} — 영문 원본이 없다: ${docsDir}/${twin} (.ko.md 미러는 원본 없이 단독으로 존재할 수 없다 — 원본을 만들거나 이름을 정리하세요)`
      : `${docsDir}/${rel} — 한국어 미러가 없다: ${docsDir}/${twin} (원본을 번역해 .ko.md 로 만들고 docs/README 인덱스도 함께 갱신하세요)`;
    failures.push({ doc: rel, twin, message });
  }

  return { ok: failures.length === 0, failures, checked: docs.length };
}

const EVIDENCE_DOCS = ['safety-contract.md', 'safety-contract.ko.md'];
const EVIDENCE_PATH = /`((?:crates|packages|scripts|examples)\/[^`]+)`/g;
const CITATION_SUFFIX = /:\d+(?:[-,]\d+)*\+?$/;

export function verifyEvidencePaths(root, { docsDir = 'docs' } = {}) {
  const failures = [];
  const present = EVIDENCE_DOCS.filter((name) => existsSync(join(root, docsDir, name)));
  for (const name of EVIDENCE_DOCS) {
    const rel = join(docsDir, name);
    if (present.length > 0 && present.length < EVIDENCE_DOCS.length && !present.includes(name)) {
      failures.push({ message: `${rel} — 안전 계약 문서의 짝이 없다` });
      continue;
    }
    if (!present.includes(name)) continue;
    const lines = readFileSync(join(root, rel), 'utf8').split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      for (const [, token] of line.matchAll(EVIDENCE_PATH)) {
        const path = token.replace(CITATION_SUFFIX, '');
        if (!existsSync(join(root, path))) {
          failures.push({ message: `${rel}:${index + 1} — 근거 경로가 없다: ${path}` });
        }
      }
    }
  }
  return { ok: failures.length === 0, failures };
}

const LEGACY_PACKAGE =
  '@unikit-bridge/(?:types|node|bun|tauri|react-native|react|testing|devtools|cli)(?![\\w-])';
const MODULE_REF = new RegExp(
  String.raw`(?:\b(?:import|export)\s*(?:type\s*)?(?:(?!\n\s*\n)[^;])*?\bfrom\s*|\brequire\s*\(\s*|\bimport\s*(?:\(\s*)?)(['"])(${LEGACY_PACKAGE})\1`,
  'g',
);
const COMMAND_LINE = /^\s*(?:[$>]\s?)?(?:bunx?|npx|npm|yarn|pnpm)\b/;
const LEGACY_ARGUMENT = new RegExp(`^(${LEGACY_PACKAGE})(?=@|$)`);
const INLINE_CODE = /`([^`]+)`/g;
const FROM_CLAUSE_REF = new RegExp(String.raw`\bfrom\s*(['"])(${LEGACY_PACKAGE})\1`, 'g');
const STATEMENT_START = /^\s*(?:import|export|const|let|var)\b|^\s*(?:require|import)\(/;
const FENCE_OPEN = /^\s*(`{3,}|~{3,})\s*(\S*)/;
const SHELL_FENCE = /^(?:sh|bash|shell|console|zsh|fish)$/i;

function executableDocs(root, docsDir) {
  const top = readdirSync(join(root, docsDir), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => join(docsDir, entry.name));
  const extending = join(docsDir, 'extending');
  const nested = existsSync(join(root, extending))
    ? readdirSync(join(root, extending))
        .filter((name) => name.endsWith('.md'))
        .map((name) => join(extending, name))
    : [];
  return ['README.md', 'README.ko.md', ...top.sort(), ...nested.sort()];
}

export function stripShellComment(text) {
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === '\\' && quote === '"') {
        i += 1;
        continue;
      }
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '#' && (i === 0 || /\s/.test(text[i - 1]))) return text.slice(0, i);
  }
  return text;
}

export function shellArguments(command) {
  const args = [];
  let current = '';
  let start = -1;
  let quote = null;
  for (let i = 0; i < command.length; i++) {
    const char = command[i];
    if (char === '\\' && quote !== "'" && i + 1 < command.length) {
      if (start < 0) start = i;
      current += command[++i];
      continue;
    }
    if (quote) {
      if (start < 0) start = i;
      if (char === quote) quote = null;
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      if (start < 0) start = i;
      quote = char;
      continue;
    }
    if (/[\s;|&]/.test(char)) {
      if (current !== '') {
        args.push({ value: current, start });
        current = '';
        start = -1;
      }
      continue;
    }
    if (start < 0) start = i;
    current += char;
  }
  if (current !== '') args.push({ value: current, start });
  return args;
}

export function shellSegments(command) {
  const segments = [];
  let start = 0;
  let quote = null;
  for (let i = 0; i < command.length; i++) {
    const char = command[i];
    if (char === '\\' && quote !== "'" && i + 1 < command.length) {
      i += 1;
      continue;
    }
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === ';' || char === '|' || char === '&') {
      segments.push({ value: command.slice(start, i), start });
      if ((char === '|' || char === '&') && command[i + 1] === char) i += 1;
      start = i + 1;
    }
  }
  segments.push({ value: command.slice(start), start });
  return segments;
}

const EVAL_FLAGS = new Set(['-e', '--eval', '-p', '--print']);
const SHELL_WORDS = new Set(
  'bun bunx npm npx yarn pnpm node cargo git echo cd ls mkdir rm cp mv curl wget sh bash zsh unikit rustup rustc docker python python3 pip make tar cat export set source sudo open xcrun pod gradle xcodebuild swift java gh'.split(
    ' ',
  ),
);
const SHELL_SPAN = /^\s*(?:[$>]\s?)?([\w-]+)\b/;

function embeddedJsPrograms(command) {
  const programs = [];
  for (const segment of shellSegments(command)) {
    const yaml = YAML_RUN.exec(segment.value);
    const candidate = yaml
      ? { value: segment.value.slice(yaml[0].length), start: segment.start + yaml[0].length }
      : segment;
    if (!/^\s*(?:bun|node)\s/.test(candidate.value)) continue;
    const args = shellArguments(candidate.value);
    for (const [index, arg] of args.entries())
      if (EVAL_FLAGS.has(arg.value) && args[index + 1])
        programs.push({
          value: args[index + 1].value,
          start: candidate.start + args[index + 1].start,
        });
  }
  return programs;
}

function moduleReferences(source) {
  return [...stripJsComments(source).matchAll(MODULE_REF)].map((match) => ({
    value: match[2],
    offset: match.index + match[0].lastIndexOf(match[2]),
  }));
}

const YAML_RUN = /^\s*-?\s*run:\s*[|>]?-?\s*/;

function legacyPackageArguments(command) {
  const found = [];
  for (const segment of shellSegments(command)) {
    const yaml = YAML_RUN.exec(segment.value);
    const candidate = yaml
      ? { value: segment.value.slice(yaml[0].length), start: segment.start + yaml[0].length }
      : segment;
    if (!COMMAND_LINE.test(candidate.value)) continue;
    for (const arg of shellArguments(candidate.value)) {
      const match = LEGACY_ARGUMENT.exec(arg.value);
      if (match) found.push({ value: match[1], start: candidate.start + arg.start });
    }
  }
  return found;
}

export function stripJsComments(text) {
  let out = '';
  let quote = null;
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (quote) {
      out += char;
      if (char === '\\' && quote !== '`' && i + 1 < text.length) out += text[++i];
      else if (char === quote) quote = null;
      i += 1;
      continue;
    }
    if (char === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (char === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
    out += char;
    i += 1;
  }
  return out;
}

export function verifyExecutablePackageRefs(root, { docsDir = 'docs' } = {}) {
  /** @type {{ message: string }[]} */
  const failures = [];
  for (const rel of executableDocs(root, docsDir)) {
    if (!existsSync(join(root, rel))) continue;
    /** @type {{ line: number, message: string }[]} */
    const docFailures = [];
    const lines = readFileSync(join(root, rel), 'utf8').split(/\r?\n/);
    const failure = (line, name) => ({
      line,
      message: `${rel}:${line} — 실행 예제가 이전 패키지를 사용한다: ${name}`,
    });
    const fenceLines = fenceMask(lines);
    const prose = lines.map((line, index) => (fenceLines[index] ? '' : line)).join('\n');
    const lineStarts = prose
      .split('\n')
      .reduce((starts, text) => [...starts, starts.at(-1) + text.length + 1], [0]);
    const lineOf = (offset) => lineStarts.findLastIndex((start) => start <= offset) + 1;
    const spans = [...prose.matchAll(INLINE_CODE)].map((match) => ({
      text: match[1],
      start: match.index + 1,
    }));
    const spanAt = (offset) =>
      spans.find((span) => offset >= span.start && offset < span.start + span.text.length);
    const proseChars = [...prose];
    for (const span of spans)
      for (let i = 0; i < span.text.length; i += 1) proseChars[span.start + i] = ' ';
    const proseWithoutSpans = proseChars.join('');
    const report = (line, name) => docFailures.push(failure(line, name));
    const reportCommand = (command, commandOffset) => {
      for (const found of legacyPackageArguments(command))
        report(lineOf(commandOffset + found.start), found.value);
      for (const program of embeddedJsPrograms(command))
        reportImports(program.value, commandOffset + program.start);
    };
    const reportImports = (source, sourceOffset) => {
      for (const reference of moduleReferences(source))
        report(lineOf(sourceOffset + reference.offset), reference.value);
    };
    let fence = null;
    let shellBlock = false;
    let block = { lines: [], texts: [] };
    const flushBlock = () => {
      if (block.texts.length > 0 && !shellBlock) {
        let joined = '';
        for (const text of block.texts) joined += `${text}\n`;
        const stripped = stripJsComments(joined);
        const starts = stripped
          .split('\n')
          .reduce((acc, text) => [...acc, acc.at(-1) + text.length + 1], [0]);
        for (const reference of moduleReferences(stripped)) {
          const index = starts.findLastIndex((start) => start <= reference.offset);
          report(block.lines[index], reference.value);
        }
      }
      block = { lines: [], texts: [] };
    };
    let carried = [];
    const reportPieces = (pieces) => {
      let cursor = 0;
      const ranges = pieces.map((piece) => {
        const range = { from: cursor, to: cursor + piece.text.length, line: piece.line };
        cursor += piece.text.length + 1;
        return range;
      });
      const command = pieces.map((piece) => piece.text).join(' ');
      const lineAt = (offset) =>
        (ranges.find((entry) => offset >= entry.from && offset <= entry.to) ?? ranges[0]).line;
      for (const found of legacyPackageArguments(command)) report(lineAt(found.start), found.value);
      for (const program of embeddedJsPrograms(command))
        for (const reference of moduleReferences(program.value))
          report(lineAt(program.start + reference.offset), reference.value);
    };
    const flushCarried = () => {
      if (carried.length > 0) reportPieces(carried);
      carried = [];
    };
    let pendingImport = false;
    for (const [index, line] of lines.entries()) {
      const marker = FENCE_OPEN.exec(line);
      if (marker) {
        if (fence === null) {
          fence = marker[1];
          shellBlock = SHELL_FENCE.test(marker[2]);
          flushCarried();
        } else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) {
          fence = null;
          flushBlock();
        }
        continue;
      }
      if (fence !== null) {
        block.lines.push(index + 1);
        block.texts.push(line);
      }
      const source =
        fence !== null
          ? line
          : proseWithoutSpans.slice(lineStarts[index], lineStarts[index + 1] - 1);
      if (fence === null) {
        const startsStatement = STATEMENT_START.test(source);
        const clauseRef = startsStatement ? MODULE_REF : pendingImport ? FROM_CLAUSE_REF : null;
        if (clauseRef) for (const match of source.matchAll(clauseRef)) report(index + 1, match[2]);
        if (startsStatement) {
          const opens = (source.match(/\{/g) ?? []).length;
          const closes = (source.match(/\}/g) ?? []).length;
          pendingImport = !/\bfrom\b/.test(source) && opens > closes;
        } else if (pendingImport && (/\bfrom\b/.test(source) || source.trim() === ''))
          pendingImport = false;
      }
      const commandLine = stripShellComment(source);
      const pieces = [...carried, { text: commandLine, line: index + 1 }];
      if (/\\\s*$/.test(commandLine)) {
        pieces[pieces.length - 1] = { text: commandLine.replace(/\\\s*$/, ''), line: index + 1 };
        carried = pieces;
      } else {
        reportPieces(pieces);
        carried = [];
      }
    }
    flushCarried();
    flushBlock();
    for (const span of spans) {
      const stripped = stripShellComment(span.text);
      const firstWord = SHELL_SPAN.exec(stripped)?.[1];
      if (firstWord && SHELL_WORDS.has(firstWord)) reportCommand(stripped, span.start);
      else reportImports(span.text, span.start);
    }
    docFailures.sort((a, b) => a.line - b.line);
    failures.push(...docFailures.map(({ line, ...entry }) => entry));
  }
  return { ok: failures.length === 0, failures };
}

function fenceMask(lines) {
  const mask = lines.map(() => false);
  let fence = null;
  for (const [index, line] of lines.entries()) {
    const marker = FENCE_OPEN.exec(line);
    if (marker) {
      if (fence === null) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) {
        mask[index] = true;
        fence = null;
        continue;
      }
      mask[index] = true;
      continue;
    }
    mask[index] = fence !== null;
  }
  return mask;
}

function run() {
  const root = process.cwd(); // bun run/node scripts는 저장소 루트에서 실행한다(api-surface와 같은 관례).
  const report = verifyDocs(root);
  const mirror = verifyMirrors(root);
  const failures = [
    ...report.failures,
    ...mirror.failures,
    ...verifyEvidencePaths(root).failures,
    ...verifyExecutablePackageRefs(root).failures,
  ];
  // fail-closed: 불일치 판정을 마커 존재 판정보다 먼저 본다. 영역 파싱이 전부 깨진
  // 입력(CRLF, end 마커 뒤 공백, 종결 없는 begin)에서는 regions가 0이므로, 이 검사를
  // 먼저 하면 드리프트가 "no docs:sync markers found"로 위장해 거짓 통과한다.
  if (failures.length > 0) {
    console.error(`docs-gate: ${failures.length}개 불일치 — 문서와 현실이 갈라졌다:`);
    for (const f of failures) console.error(`  - ${f.message}`);
    process.exitCode = 1;
    return;
  }
  const mirrorLine = `docs-gate: mirror 완전성 ${mirror.checked}개 문서 검사 — en/ko 쌍 정합 (스코프: 최상위 + ${MIRROR_SCOPE_SUBDIRS.join('/')})`;
  if (report.regions.length === 0) {
    // 결정 고정: 마커 0 허용은 점진 채택 정책 — fail 전환하지 않는다. 다만 이
    // 출력이 "게이트가 실제로 docs를 봤는지"의 유일 증거이므로, 마커 0이
    // 의도인지 확인하라는 안내는 유지한다(docs-gate.test.ts가 이 행동을 고정).
    console.log(
      'docs-gate: no docs:sync markers found (게이트 우회 없음 확인용 — 마커 0이 의도인지 확인하세요)',
    );
    console.log(mirrorLine);
    return;
  }
  const files = new Set(report.regions.map((r) => r.doc)).size;
  console.log(`docs-gate: ${report.regions.length} synced region(s) in ${files} file(s) verified`);
  console.log(mirrorLine);
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) run();
