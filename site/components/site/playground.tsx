'use client';

import { Check, ChevronDown, Play } from 'lucide-react';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { compileFormula } from '../../playground-core/formula.mjs';

const operators = {
  add: { label: '더하기', sign: '+' },
  multiply: { label: '곱하기', sign: '*' },
} as const;
const steps = [
  { title: 'WASM 생성', detail: '연산자와 상수를 바이트로 바꿔 새 수식 모듈을 만듭니다.' },
  { title: '런타임 연결', detail: '새 모듈의 eval 함수를 미리 빌드한 rustra에 연결합니다.' },
  { title: '결과 반환', detail: 'rustra가 입력값을 수식에 넣고 정수 결과를 돌려줍니다.' },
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

const fieldClass = 'playground-field h-11 min-w-0 w-full rounded-md text-base';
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
  const resultText = progress.stage === 'success' ? progress.value.toString() : null;
  return (
    <>
      <div className="playground-workbench grid min-w-0 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <form onSubmit={run} aria-labelledby="playground-run-title" className="grid min-w-0 gap-4 p-4 sm:p-5 lg:p-6">
          <h2 id="playground-run-title" className="text-lg font-semibold">입력</h2>
          <fieldset disabled={busy} className="grid min-w-0 grid-cols-2 gap-3">
            <legend className="mb-2 text-sm font-semibold">01 수식 만들기</legend>
            <label className={labelClass}>
              연산자
              <span className="relative min-w-0">
                <select value={operator} onChange={event => { setOperator(event.target.value as Operator); resetResult(); }} className={`${fieldClass} playground-select`}>
                  {Object.entries(operators).map(([name, item]) => <option key={name} value={name}>{item.label} ({item.sign})</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute inset-e-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              </span>
            </label>
            <label className={labelClass}>
              더할 상수
              <input value={offset} onChange={event => { setOffset(event.target.value); resetResult(); }} aria-invalid={attempted && extra === null} maxLength={12} className={fieldClass} />
            </label>
            <pre className="site-mono col-span-2 overflow-x-auto rounded-md bg-muted px-3 py-2 text-xs sm:text-sm" aria-label="컴파일되는 수식" tabIndex={0}><code>({`left ${operators[operator].sign} right`}) + ({extra ?? '상수'})</code></pre>
          </fieldset>
          <fieldset disabled={busy} className="grid min-w-0 grid-cols-2 gap-3">
            <legend className="mb-2 text-sm font-semibold">02 숫자 넣기</legend>
            <label className={labelClass}>
              왼쪽 값
              <input value={left} onChange={event => { setLeft(event.target.value); resetResult(); }} aria-invalid={attempted && a === null} maxLength={16} className={fieldClass} />
            </label>
            <label className={labelClass}>
              오른쪽 값
              <input value={right} onChange={event => { setRight(event.target.value); resetResult(); }} aria-invalid={attempted && b === null} maxLength={16} className={fieldClass} />
            </label>
          </fieldset>
          {invalid && <p role="alert" className="text-sm text-[var(--lab-error)]">상수는 ±999,999 이내, 입력값은 -2,147,483,648부터 2,147,483,647 사이의 정수여야 합니다.</p>}
          <button type="submit" disabled={busy} className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-default disabled:opacity-60 sm:justify-self-start">
            <Play className="size-4" aria-hidden />{busy ? '처리 중…' : '컴파일하고 실행'}
          </button>
        </form>
        <section aria-labelledby="playground-result-title" className="playground-terminal flex min-h-36 flex-col p-4 sm:p-5 lg:p-6">
          <div className="flex min-h-7 flex-wrap items-center justify-between gap-2 border-b border-[var(--lab-result-muted)]/50 pb-3">
            <h2 id="playground-result-title" className="text-lg font-semibold">실행 결과</h2>
            {resultText !== null && <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--lab-result-success)]"><Check className="size-3.5" aria-hidden />실행 성공</span>}
          </div>
          <output aria-labelledby="playground-result-title" className="block py-4 [overflow-wrap:anywhere] md:my-auto">
            {resultText === null ? (
              <span className="text-sm text-[var(--lab-result-muted)]">{busy ? '컴파일 및 실행 중…' : progress.stage === 'error' ? '실행하지 못했습니다.' : '실행하면 계산 결과가 여기에 표시됩니다.'}</span>
            ) : (
              <>
                <span className="site-mono block text-sm text-[var(--lab-result-muted)]">({a} {operators[operator].sign} {b}) + ({extra})</span>
                <span className={`site-mono mt-2 block font-semibold tabular-nums ${resultText.length > 12 ? 'text-xl' : 'text-4xl lg:text-5xl'}`}>{resultText}</span>
              </>
            )}
          </output>
        </section>
      </div>
      <section className="mt-6 sm:mt-7" aria-labelledby="playground-trace-title">
        <h2 id="playground-trace-title" className="text-lg font-semibold">실행 과정</h2>
        <ol className="mt-2 grid border-y border-[var(--lab-edge)] md:grid-cols-3" aria-live="polite">
          {steps.map((step, index) => (
            <li key={step.title} className="grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1 px-1 py-3 text-sm not-first:border-t not-first:border-[var(--lab-edge)] md:px-3 md:not-first:border-t-0 md:not-first:border-l">
              <span className="site-mono text-xs text-muted-foreground" aria-hidden>0{index + 1}</span>
              <strong>{step.title}</strong>
              <span className={index < current ? 'text-xs font-semibold text-[var(--lab-success)]' : 'text-xs text-muted-foreground'}>{index < current ? '완료' : index === current ? (progress.stage === 'error' ? '실패' : '진행 중') : '대기'}</span>
              <p className="col-start-2 col-end-4 text-sm leading-relaxed break-keep text-muted-foreground">{step.detail}{index === 0 && progress.stage === 'success' && ` (${progress.formula.bytes.length} 바이트)`}</p>
            </li>
          ))}
        </ol>
        {progress.stage === 'error' && <pre tabIndex={0} role="alert" className="mt-3 max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-xs text-[var(--lab-error)]">{progress.message}</pre>}
      </section>
      <details className="playground-workbench mt-4 lg:mt-5">
        <summary className="cursor-pointer rounded-xl px-4 py-3 text-sm font-semibold sm:px-5">생성된 WASM과 Rust 소스 보기</summary>
        <div className="grid min-w-0 gap-3 px-4 pb-4 sm:px-5 sm:pb-5">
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
