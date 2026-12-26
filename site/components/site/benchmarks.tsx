'use client';

import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { BenchmarkSummary } from '../../app/benchmarks';

const platforms = [
  {
    key: 'android',
    label: 'Android 15 에뮬레이터',
    anchor: 'android-hermes-release-단건과-32건-배치',
  },
  {
    key: 'ios',
    label: 'iOS 26.0.1 시뮬레이터',
    anchor: 'ios-시뮬레이터-hermes-release-단건과-32건-배치',
  },
] as const;

export function Benchmarks({ data }: { data: BenchmarkSummary }) {
  const [platform, setPlatform] = useState<(typeof platforms)[number]>(platforms[0]);
  const { count, unikit, nitro, nitroAsync } = data[platform.key];
  const rows = [
    { name: 'Unikit', values: unikit },
    { name: 'Nitro 네이티브 Promise', values: nitroAsync },
    { name: 'Nitro 동기 + Promise.resolve', values: nitro },
  ];
  const max = Math.max(...rows.flatMap(({ values }) => values.map(({ value }) => value)));

  return (
    <section className="evidence" id="benchmarks" aria-labelledby="benchmark-title">
      <div className="wrap block-row">
        <div>
          <h2 id="benchmark-title">덧셈 32건을 한 번에</h2>
          <p aria-live="polite">
            {platform.label}에서 Unikit의 네이티브 배치 처리량은 개별 호출 32건을{' '}
            <code>Promise.all</code>로 묶었을 때의{' '}
            <strong>{(unikit[1].value / unikit[2].value).toFixed(2)}배</strong>였습니다.
          </p>
          <a href={`/docs/benchmarks#${platform.anchor}`}>
            측정 조건과 실행 기록 <ArrowRight />
          </a>
          <a href="/docs/benchmarks#nodejs-배치-처리량">
            Node.js 배치 처리량: Promise.all의 {data.nodeRatio.toFixed(2)}배 <ArrowRight />
          </a>
        </div>
        <div>
          <div className="benchmark-switch" role="group" aria-label="React Native 측정 환경">
            {platforms.map((item) => (
              <button
                key={item.key}
                aria-pressed={platform === item}
                onClick={() => setPlatform(item)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <table>
            <caption>항목당 시간 중앙값 · µs · 낮을수록 빠름</caption>
            <thead>
              <tr>
                <th scope="col">호출 방식</th>
                <th scope="col">단건</th>
                <th scope="col">
                  Promise.all
                  <br />
                  32건
                </th>
                <th scope="col">
                  배치
                  <br />
                  32건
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
            Unikit 개발 버전 · Nitro 0.37.2 · Hermes Release · x86_64 · 앱 실행 {count}회
          </small>
        </div>
      </div>
    </section>
  );
}
