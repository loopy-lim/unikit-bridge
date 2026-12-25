'use client';

import { useState } from 'react';
import {
  ArrowRight,
  Braces,
  Check,
  CodeXml,
  FileJson,
  CornerDownLeft,
  UserRound,
  Cable,
  Radio,
  RotateCcw,
  Search,
  Terminal,
  type LucideIcon,
} from 'lucide-react';
import { platforms } from '@/components/site/hosts';

function Stage({ icon: Icon, title, detail }: { icon: LucideIcon; title: string; detail: string }) {
  return (
    <div className="trace-node">
      <Icon aria-hidden size={22} />
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  );
}

function Edge() {
  return (
    <span className="trace-edge" aria-hidden>
      <ArrowRight size={16} />
    </span>
  );
}

export function Echo({ ko }: { ko: boolean }) {
  const initial = 'hello from TypeScript';
  const [message, setMessage] = useState(initial);
  const [prefix, setPrefix] = useState(false);
  const result = prefix ? `Rust: ${message}` : message;
  return (
    <section className="lab" aria-labelledby="echo-title">
      <div className="lab-bar">
        <strong id="echo-title">
          <Terminal size={16} aria-hidden />
          {ko ? 'echo 호출 시뮬레이터' : 'Simulate an echo call'}
        </strong>
        <button
          onClick={() => {
            setMessage(initial);
            setPrefix(false);
          }}
        >
          <RotateCcw size={14} />
          {ko ? '초기화' : 'Reset'}
        </button>
      </div>
      <div className="trace echo-trace">
        <label className="trace-node">
          <strong>
            <CodeXml aria-hidden size={18} />
            TypeScript
          </strong>
          <span>{ko ? '메시지 입력' : 'Enter a message'}</span>
          <input value={message} maxLength={80} onChange={(e) => setMessage(e.target.value)} />
        </label>
        <Edge />
        <div className="trace-node">
          <strong>
            <Braces aria-hidden size={18} />
            Rust
          </strong>
          <span>fn echo(input)</span>
          <button className="prefix" aria-pressed={prefix} onClick={() => setPrefix(!prefix)}>
            <span>{prefix && <Check size={13} aria-hidden />}</span>
            {ko ? 'Rust: 붙이기' : 'Prefix Rust:'}
          </button>
        </div>
        <Edge />
        <div className="trace-node trace-result">
          <strong>
            <CornerDownLeft aria-hidden size={18} />
            {ko ? '반환값' : 'Result'}
          </strong>
          <span>result.message</span>
          <output>{JSON.stringify(result)}</output>
        </div>
      </div>
      <div className="console site-mono">
        <span>src/index.ts</span>
        <code>
          await echo({'{ message: '}
          <b>{JSON.stringify(message)}</b>
          {' }'})
        </code>
      </div>
    </section>
  );
}

export function Flow({ ko, path }: { ko: boolean; path: string }) {
  const events = path === 'events-and-channels';
  const [second, setSecond] = useState(false);
  const [host, setHost] = useState(platforms.node);
  const options = events
    ? ko
      ? ['이벤트', '채널']
      : ['Event', 'Channel']
    : ko
      ? ['코드 생성', '명령 실행']
      : ['Generate', 'Invoke'];
  return (
    <figure className="lab">
      <div className="lab-bar">
        {options.map((label, i) => (
          <button key={label} aria-pressed={second === !!i} onClick={() => setSecond(!!i)}>
            {label}
          </button>
        ))}
        {!events && second && (
          <select
            aria-label={ko ? '호스트' : 'Host'}
            value={host.name}
            onChange={(e) =>
              setHost(Object.values(platforms).find((item) => item.name === e.target.value)!)
            }
          >
            {Object.values(platforms).map((item) => (
              <option key={item.name}>{item.name}</option>
            ))}
          </select>
        )}
      </div>
      <div className="trace" aria-live="polite" key={`${second}-${host.name}`}>
        {events ? (
          <>
            <Stage icon={Braces} title="Rust" detail={second ? 'send' : 'emit'} />
            <Edge />
            <Stage
              icon={second ? Cable : Radio}
              title={options[Number(second)]}
              detail={second ? 'createChannel' : 'subscribeEvent'}
            />
            <Edge />
            <div className="receivers">
              {(second ? ['A'] : ['A', 'B', 'C']).map((id) => (
                <span key={id}>
                  <UserRound size={15} aria-hidden />
                  {second ? (ko ? '호출자' : 'Caller') : ko ? '구독자' : 'Subscriber'} {id}
                </span>
              ))}
            </div>
          </>
        ) : second ? (
          <>
            <Stage icon={CodeXml} title="TypeScript" detail="addNumbers()" />
            <Edge />
            <Stage icon={host.icon} title={host.name} detail={host.transport} />
            <Edge />
            <Stage icon={Braces} title="Rust" detail="add_numbers()" />
          </>
        ) : (
          <>
            <Stage icon={Braces} title="Rust" detail="#[command]" />
            <Edge />
            <Stage icon={FileJson} title="schema.json" detail="rustra codegen" />
            <Edge />
            <Stage icon={CodeXml} title="TypeScript" detail="commands.ts" />
          </>
        )}
      </div>
      <figcaption>
        {events
          ? second
            ? ko
              ? '다운로드 진행률은 요청한 화면에만 보냅니다.'
              : 'Only the caller receives download progress.'
            : ko
              ? '연결 상태는 구독한 모든 화면에 보냅니다.'
              : 'Every subscriber receives connection changes.'
          : second
            ? ko
              ? '결과는 같은 경로를 거꾸로 돌아옵니다.'
              : 'The result travels back along the same path.'
            : ko
              ? 'Rust의 입력·출력 타입으로 클라이언트를 생성합니다.'
              : 'The Rust input and output types define the generated client.'}
      </figcaption>
    </figure>
  );
}

export function ErrorLookup({ codes, ko }: { codes: { text: string; id: string }[]; ko: boolean }) {
  const [term, setTerm] = useState('');
  const matches = codes.filter((code) => code.text.includes(term.toLowerCase().trim()));
  const label = ko ? '에러 코드 찾기' : 'Find an error code';
  return (
    <section className="lab lookup">
      <label className="lab-bar">
        <Search size={17} />
        <input
          type="search"
          aria-label={label}
          placeholder={`${label} · transport.timeout`}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        <span role="status">
          {matches.length} / {codes.length}
        </span>
      </label>
      <div>
        {matches.map((code) => (
          <a key={code.id} href={`#${code.id}`}>
            {code.text}
          </a>
        ))}
        {!matches.length && (ko ? '일치하는 코드가 없습니다.' : 'No matching codes.')}
      </div>
    </section>
  );
}
