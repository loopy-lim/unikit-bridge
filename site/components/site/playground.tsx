'use client';

import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { compileFormula } from '../../playground-core/formula.mjs';

const operators = {
  add: { label: '더하기', sign: '+' },
  multiply: { label: '곱하기', sign: '*' },
} as const;
const steps = [
  { title: '수식 → WASM', detail: '연산자를 WASM 명령으로, 상수를 정수 바이트로 변환해 eval 함수가 든 새 모듈을 만듭니다.' },
  { title: 'rustra 런타임 연결', detail: '미리 빌드해 둔 Rust WASM을 불러와 수식 모듈의 eval을 formula.eval로 연결합니다.' },
  { title: 'Rust 명령 호출', detail: 'run_command가 rustra에 등록된 calculate를 호출합니다. calculate는 수식 모듈을 실행하고 i64 결과를 BigInt로 돌려줍니다.' },
];

async function loadRuntime() {
  const response = await fetch('/playground-engine.wasm');
  if (!response.ok) throw new Error(`런타임 다운로드 실패 (HTTP ${response.status})`);
  return WebAssembly.compile(await response.arrayBuffer());
}

type Operator = keyof typeof operators;
type Progress = { stage: 'idle' | 'compile' | 'load' | 'invoke' } | { stage: 'success'; formula: ReturnType<typeof compileFormula>; value: bigint } | { stage: 'error'; failed: 'compile' | 'load' | 'invoke'; message: string };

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
  const runtime = useRef<WebAssembly.Module | null>(null);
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

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    setAttempted(true);
    if (a === null || b === null || extra === null) return;

    running.current = true;
    let phase: 'compile' | 'load' | 'invoke' = 'compile';
    setProgress({ stage: phase });
    try {
      const formula = compileFormula(operator, extra);
      const { instance } = await WebAssembly.instantiate(formula.bytes);
      phase = 'load';
      setProgress({ stage: phase });
      const module = runtime.current ?? (runtime.current = await loadRuntime());
      const engine = await WebAssembly.instantiate(module, { formula: instance.exports });
      const invoke = engine.exports.run_command;
      if (typeof invoke !== 'function') throw new Error('WASM에 run_command 함수가 없습니다.');
      phase = 'invoke';
      setProgress({ stage: phase });
      const value: unknown = invoke(a, b);
      if (typeof value !== 'bigint' || value === -(1n << 63n)) throw new Error('rustra가 명령을 완료하지 못했습니다.');
      setProgress({ stage: 'success', value, formula });
    } catch (error) {
      setProgress({ stage: 'error', failed: phase, message: error instanceof Error ? error.message : '실행에 실패했습니다.' });
    } finally {
      running.current = false;
    }
  }

  function resetResult() { setProgress({ stage: 'idle' }); }

  const current = progress.stage === 'error' ? stageIndex[progress.failed] : stageIndex[progress.stage];
  return (
    <>
      <form onSubmit={run} aria-labelledby="playground-run-title" className="overflow-hidden rounded-xl border border-border bg-card">
        <h2 id="playground-run-title" className="border-b border-border px-4 py-3 text-sm font-semibold sm:px-5">컴파일할 수식</h2>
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
          <button type="submit" disabled={busy} className="site-focusable h-11 cursor-pointer rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground disabled:cursor-default disabled:opacity-60 sm:justify-self-start">
            {busy ? '처리 중…' : '컴파일하고 실행'}
          </button>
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
                <span className="ml-auto text-xs font-medium">{index < current ? '완료' : index === current ? (progress.stage === 'error' ? '실패' : '진행 중') : '대기'}</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{step.detail}{index === 0 && progress.stage === 'success' && ` (${progress.formula.bytes.length} 바이트)`}</p>
            </li>
          ))}
        </ol>
        {progress.stage === 'error' && <pre tabIndex={0} role="alert" className="site-focusable mt-3 max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted p-3 text-xs">{progress.message}</pre>}
      </section>
      <details className="mt-5">
        <summary className="site-focusable cursor-pointer py-2 text-sm font-medium">생성된 WASM과 Rust 소스 보기</summary>
        <div className="mt-2 grid min-w-0 gap-3">
          <figure className="rustra-code-sample min-w-0 overflow-hidden rounded-xl border border-border bg-card">
            <figcaption className="site-mono border-b border-border bg-muted/45 px-3 py-2 text-xs font-medium text-foreground sm:px-4">01 · 수식 모듈 · WebAssembly 텍스트 (WAT)</figcaption>
            {progress.stage === 'success' ? (
              <pre className="site-mono overflow-x-auto px-3 py-3 text-xs leading-relaxed sm:px-4 sm:text-sm" tabIndex={0} aria-label="생성된 수식 모듈"><code>{progress.formula.text}</code></pre>
            ) : <p className="px-3 py-3 text-sm text-muted-foreground sm:px-4">컴파일하고 실행하면 생성된 수식 모듈을 볼 수 있습니다.</p>}
          </figure>
          {children}
        </div>
      </details>
    </>
  );
}
