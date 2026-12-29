'use client';

import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { BenchmarkSummary } from '../../app/benchmarks';

const platforms = [
  {
    key: 'android',
    labelKo: 'Android 15 에뮬레이터',
    labelEn: 'Android 15 emulator',
    anchorKo: 'android-hermes-release-단건과-32건-배치',
    anchorEn: 'android-hermes-release-single-calls-and-batches-of-32',
  },
  {
    key: 'ios',
    labelKo: 'iOS 26.0.1 시뮬레이터',
    labelEn: 'iOS 26.0.1 simulator',
    anchorKo: 'ios-시뮬레이터-hermes-release-단건과-32건-배치',
    anchorEn: 'ios-simulator-hermes-release-single-calls-and-batches-of-32',
  },
] as const;

export function Benchmarks({ data, ko = true }: { data: BenchmarkSummary; ko?: boolean }) {
  const [platform, setPlatform] = useState<(typeof platforms)[number]>(platforms[0]);
  const { count, unikit, nitro, nitroAsync } = data[platform.key];
  const rows = [
    { name: 'Unikit', values: unikit },
    {
      name: ko ? 'Nitro 네이티브 Promise' : 'Nitro native Promise',
      values: nitroAsync,
    },
    {
      name: ko ? 'Nitro 동기 + Promise.resolve' : 'Nitro sync + Promise.resolve',
      values: nitro,
    },
  ];
  const max = Math.max(...rows.flatMap(({ values }) => values.map(({ value }) => value)));
  const docsBase = ko ? '/docs/benchmarks' : '/docs/en/benchmarks';
  const label = ko ? platform.labelKo : platform.labelEn;
  const anchor = ko ? platform.anchorKo : platform.anchorEn;
  const nodeAnchor = ko ? 'nodejs-배치-처리량' : 'nodejs-batch-throughput';

  return (
    <section className="evidence" id="benchmarks" aria-labelledby="benchmark-title">
      <div className="wrap block-row">
        <div>
          <span className="section-kicker site-mono">
            {ko ? '04 · 성능 측정' : '04 · BENCHMARKS'}
          </span>
          <h2 id="benchmark-title">{ko ? '덧셈 32건을 한 번에' : '32 additions in one batch'}</h2>
          <p aria-live="polite">
            {ko ? (
              <>
                {label}에서 Unikit의 네이티브 배치 처리량은 개별 호출 32건을{' '}
                <code>Promise.all</code>로 묶었을 때의{' '}
                <strong>{(unikit[1].value / unikit[2].value).toFixed(2)}배</strong>였습니다.
              </>
            ) : (
              <>
                On {label}, Unikit native batch throughput ran{' '}
                <strong>{(unikit[1].value / unikit[2].value).toFixed(2)}×</strong> faster than
                grouping 32 individual calls with <code>Promise.all</code>.
              </>
            )}
          </p>
          <a href={`${docsBase}#${anchor}`}>
            {ko ? '측정 조건과 실행 기록' : 'Methodology and receipts'} <ArrowRight />
          </a>
          <a href={`${docsBase}#${nodeAnchor}`}>
            {ko
              ? `Node.js 배치 처리량: Promise.all의 ${data.nodeRatio.toFixed(2)}배`
              : `Node.js batch throughput: ${data.nodeRatio.toFixed(2)}× over Promise.all`}{' '}
            <ArrowRight />
          </a>
        </div>
        <div>
          <div
            className="benchmark-switch"
            role="group"
            aria-label={ko ? 'React Native 측정 환경' : 'React Native benchmark target'}
          >
            {platforms.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={platform === item}
                onClick={() => setPlatform(item)}
              >
                {ko ? item.labelKo : item.labelEn}
              </button>
            ))}
          </div>
          <table>
            <caption>
              {ko
                ? '항목당 시간 중앙값 · µs · 낮을수록 빠름'
                : 'Median time per item · µs · lower is faster'}
            </caption>
            <thead>
              <tr>
                <th scope="col">{ko ? '호출 방식' : 'Call path'}</th>
                <th scope="col">{ko ? '단건' : 'Single'}</th>
                <th scope="col">
                  Promise.all
                  <br />
                  {ko ? '32건' : '× 32'}
                </th>
                <th scope="col">
                  {ko ? '배치' : 'Batch'}
                  <br />
                  {ko ? '32건' : '× 32'}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ name, values }) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  {values.map(({ mode, value }) => (
                    <td key={mode}>
                      {value.toFixed(3)}
                      <span aria-hidden="true" style={{ width: `${(value / max) * 100}%` }} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <small>
            {ko
              ? `Unikit 개발 버전 · Nitro 0.37.2 · Hermes Release · x86_64 · 앱 실행 ${count}회`
              : `Unikit dev build · Nitro 0.37.2 · Hermes Release · x86_64 · ${count} app launches`}
          </small>
        </div>
      </div>
    </section>
  );
}
