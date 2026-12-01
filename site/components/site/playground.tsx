'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { cargoBuild, formulaEnv } from '../../playground-core/cargo-build.mjs';

const operators = {
  add: { label: '더하기', sign: '+' },
  multiply: { label: '곱하기', sign: '*' },
} as const;
const endpoint = '/api/playground/compile';
const steps = [
  { title: 'Rust → WASM', host: '로컬 컴파일러', detail: 'Cargo가 수식을 Rust 함수에 넣고 wasm32 대상으로 빌드합니다. 수식이 같으면 이전 빌드를 재사용합니다.' },
  { title: 'WASM 로드', host: '브라우저', detail: '응답으로 받은 .wasm 바이트를 WebAssembly.instantiate로 로드합니다.' },
  { title: 'Rust 명령 호출', host: '브라우저', detail: 'run_command(left, right)가 rustra에 등록된 calculate를 호출합니다. Rust의 i64 결과는 JavaScript BigInt가 됩니다.' },
];

type Operator = keyof typeof operators;
type Progress = { stage: 'idle' | 'compile' | 'load' | 'invoke' } | { stage: 'success'; bytes: number; value: bigint } | { stage: 'error'; failed: 'compile' | 'load' | 'invoke'; message: string };

function integer(raw: string, min: number, max: number) {
  if (!/^[+-]?\d+$/.test(raw.trim())) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

const fieldClass = 'site-focusable h-11 min-w-0 w-full rounded-md border border-border bg-background px-3 text-base text-foreground';
const labelClass = 'grid min-w-0 gap-1.5 text-sm font-medium';
const stageIndex = { idle: -1, compile: 0, load: 1, invoke: 2, success: 3 } as const;

export function Playground({ children }: { children: ReactNode }) {
  const running = useRef(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [operator, setOperator] = useState<Operator>('add');
  const [offset, setOffset] = useState('0');
  const [left, setLeft] = useState('20');
  const [right, setRight] = useState('22');
  const [attempted, setAttempted] = useState(false);
  const [progress, setProgress] = useState<Progress>({ stage: 'idle' });
  const a = integer(left, -2147483648, 2147483647);
  const b = integer(right, -2147483648, 2147483647);
  const extra = integer(offset, -999999, 999999);
  const invalid = attempted && (a === null || b === null || extra === null);
  const busy = progress.stage === 'compile' || progress.stage === 'load' || progress.stage === 'invoke';

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal, cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(data => setAvailable(data?.enabled === true))
      .catch(() => { if (!controller.signal.aborted) setAvailable(false); });
    return () => controller.abort();
  }, []);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!available || running.current) return;
    setAttempted(true);
    if (a === null || b === null || extra === null) return;

    running.current = true;
    let phase: 'compile' | 'load' | 'invoke' = 'compile';
    setProgress({ stage: phase });
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operator, offset: extra }),
        signal: AbortSignal.timeout(70_000),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.message || `컴파일 요청 실패 (HTTP ${response.status})`);
      }
      if (response.headers.get('Content-Type') !== 'application/wasm') throw new Error('컴파일러가 WASM 파일을 보내지 않았습니다.');
      const wasm = await response.arrayBuffer();
      phase = 'load';
      setProgress({ stage: phase });
      const { instance } = await WebAssembly.instantiate(wasm);
      const invoke = instance.exports.run_command;
      if (typeof invoke !== 'function') throw new Error('WASM에 run_command 함수가 없습니다.');
      phase = 'invoke';
      setProgress({ stage: phase });
      const value: unknown = invoke(a, b);
      if (typeof value !== 'bigint' || value === -(1n << 63n)) throw new Error('rustra가 명령을 완료하지 못했습니다.');
      setProgress({ stage: 'success', value, bytes: wasm.byteLength });
    } catch (error) {
      setProgress({ stage: 'error', failed: phase, message: error instanceof Error ? error.message : '실행에 실패했습니다.' });
    } finally {
      running.current = false;
    }
  }

  function resetResult() { setProgress({ stage: 'idle' }); }

  const current = progress.stage === 'error' ? stageIndex[progress.failed] : stageIndex[progress.stage];
  const buildCommand = extra === null ? null : [
    ...Object.entries(formulaEnv(operator, extra)).map(([name, value]) => `${name}=${value}`),
    `${cargoBuild.join(' ')} --target-dir ../target/site-playground-repro`,
  ].join(' \\\n');
  return (
    <>
      <form onSubmit={run} aria-labelledby="playground-run-title" className="overflow-hidden rounded-xl border border-border bg-card">
        <h2 id="playground-run-title" className="border-b border-border px-4 py-3 text-sm font-semibold sm:px-5">컴파일할 Rust 수식</h2>
        <div className="grid gap-5 p-4 sm:p-5">
          <fieldset disabled={busy} className="grid min-w-0 grid-cols-2 gap-3">
            <label className={labelClass}>
              연산자
              <select value={operator} onChange={event => { setOperator(event.target.value as Operator); resetResult(); }} className={fieldClass}>
                {Object.entries(operators).map(([name, item]) => <option key={name} value={name}>{item.label} ({item.sign})</option>)}
              </select>
            </label>
            <label className={labelClass}>
              더할 상수
              <input value={offset} onChange={event => { setOffset(event.target.value); resetResult(); }} aria-invalid={attempted && extra === null} maxLength={12} className={fieldClass} />
            </label>
            <pre className="site-mono col-span-2 overflow-x-auto rounded-md border border-border bg-muted/40 px-3 py-2 text-xs sm:text-sm" aria-label="컴파일되는 수식" tabIndex={0}><code>({`left ${operators[operator].sign} right`}) + ({extra ?? '상수'})</code></pre>
          </fieldset>
          <fieldset disabled={busy} className="grid min-w-0 grid-cols-2 gap-3 border-t border-border pt-3">
            <legend className="pr-2 text-xs font-medium text-muted-foreground">브라우저에서 넣을 값</legend>
            <label className={labelClass}>
              왼쪽 값
              <input value={left} onChange={event => { setLeft(event.target.value); resetResult(); }} aria-invalid={attempted && a === null} maxLength={16} className={fieldClass} />
            </label>
            <label className={labelClass}>
              오른쪽 값
              <input value={right} onChange={event => { setRight(event.target.value); resetResult(); }} aria-invalid={attempted && b === null} maxLength={16} className={fieldClass} />
            </label>
          </fieldset>
          {invalid && <p role="alert" className="text-sm text-muted-foreground">상수는 ±999,999 이내, 입력값은 -2,147,483,648부터 2,147,483,647 사이의 정수여야 합니다.</p>}
          <button type="submit" disabled={busy || !available} className="site-focusable h-11 cursor-pointer rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground disabled:cursor-default disabled:opacity-60 sm:justify-self-start">
            {busy ? '처리 중…' : '컴파일하고 실행'}
          </button>
          {available === false && <p className="text-sm text-muted-foreground">이 빌드에는 컴파일러가 연결되지 않았습니다. 저장소의 <code>bun run preview:playground</code>에서 실행할 수 있습니다.</p>}
        </div>
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-4 py-3 text-sm sm:px-5">
          <label htmlFor="playground-result" className="text-muted-foreground">실행 결과</label>
          <output id="playground-result" className="site-mono break-all text-base font-medium">{progress.stage === 'success' ? progress.value.toString() : '—'}</output>
        </div>
      </form>
      <section className="mt-7" aria-labelledby="playground-trace-title">
        <h2 id="playground-trace-title" className="site-display text-xl font-semibold">실행 과정</h2>
        <ol className="mt-2 divide-y divide-border border-y border-border" aria-live="polite">
          {steps.map((step, index) => (
            <li key={step.title} className="grid gap-1 py-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                <span className="site-mono text-xs text-muted-foreground">0{index + 1}</span>
                <strong>{step.title}</strong>
                <span className="text-xs text-muted-foreground">{step.host}</span>
                <span className="ml-auto text-xs font-medium">{index < current ? '완료' : index === current ? (progress.stage === 'error' ? '실패' : '진행 중') : '대기'}</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{step.detail}{index === 0 && progress.stage === 'success' && ` (${progress.bytes.toLocaleString('ko-KR')} 바이트)`}</p>
            </li>
          ))}
        </ol>
        {progress.stage === 'error' && <pre tabIndex={0} role="alert" className="site-focusable mt-3 max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted p-3 text-xs">{progress.message}</pre>}
      </section>
      <details className="mt-5">
        <summary className="site-focusable cursor-pointer py-2 text-sm font-medium">빌드 명령과 Rust 소스 보기</summary>
        <div className="mt-2 grid min-w-0 gap-3">
          <figure className="rustra-code-sample min-w-0 overflow-hidden rounded-xl border border-border bg-card">
            <figcaption className="site-mono border-b border-border bg-muted/45 px-3 py-2 text-xs font-medium text-foreground sm:px-4">현재 수식 재현 · site/</figcaption>
            {buildCommand ? (
              <pre className="site-mono overflow-x-auto px-3 py-3 text-xs leading-relaxed sm:px-4 sm:text-sm" tabIndex={0} aria-label="현재 수식의 컴파일 명령"><code>{buildCommand}</code></pre>
            ) : <p className="px-3 py-3 text-sm text-muted-foreground sm:px-4">유효한 상수를 입력하면 명령을 볼 수 있습니다.</p>}
          </figure>
          {children}
        </div>
      </details>
    </>
  );
}
