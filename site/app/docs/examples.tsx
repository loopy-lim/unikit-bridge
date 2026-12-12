"use client";

import { useState } from "react";
import { ArrowRight, CornerDownRight, RotateCcw } from "lucide-react";

export function Echo({ ko }: { ko: boolean }) {
  const initial = "hello from TypeScript";
  const [message, setMessage] = useState(initial);
  const [prefix, setPrefix] = useState(false);
  const result = prefix ? `Rust: ${message}` : message;
  return (
    <section className="example" aria-labelledby="echo-title">
      <div className="example-title">
        <strong id="echo-title">{ko ? "메시지를 바꿔 보세요" : "Try a different message"}</strong>
        <button
          type="button"
          onClick={() => {
            setMessage(initial);
            setPrefix(false);
          }}
        >
          <RotateCcw size={15} />
          {ko ? "초기화" : "Reset"}
        </button>
      </div>
      <div className="echo-fields">
        <label>
          TypeScript · message
          <input
            maxLength={80}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
        <ArrowRight aria-hidden size={20} />
        <label>
          Rust · echo
          <select
            value={prefix ? "prefix" : "plain"}
            onChange={(event) => setPrefix(event.target.value === "prefix")}
          >
            <option value="plain">{ko ? "그대로 반환" : "Return unchanged"}</option>
            <option value="prefix">{ko ? "Rust: 붙이기" : "Add Rust: prefix"}</option>
          </select>
        </label>
      </div>
      <div className="echo-output">
        <code>await echo({`{ message: ${JSON.stringify(message)} }`})</code>
        <output>
          <CornerDownRight aria-hidden size={17} />
          {`{ message: ${JSON.stringify(result)} }`}
        </output>
      </div>
      <small>
        {ko
          ? "브라우저에서 동작을 모의합니다. 아래 단계에서는 실제 Rust 코드를 실행합니다."
          : "This browser preview simulates the call. Run the real Rust code below."}
      </small>
    </section>
  );
}

export function Flow({ ko, path }: { ko: boolean; path: string }) {
  const events = path === "events-and-channels";
  const [second, setSecond] = useState(false);
  const options = events
    ? ko
      ? ["이벤트", "채널"]
      : ["Event", "Channel"]
    : ko
      ? ["코드 생성", "명령 실행"]
      : ["Generate", "Invoke"];
  const steps = events
    ? second
      ? ["invoke", "channel", ko ? "호출자 한 명" : "One caller"]
      : ["emit", "event", ko ? "모든 구독자" : "All subscribers"]
    : second
      ? ["TypeScript", ko ? "호스트 어댑터" : "Host adapter", "Rust"]
      : ["Rust", "schema.json", "TypeScript"];
  const caption = events
    ? second
      ? ko
        ? "파일을 내려받는 동안 요청한 화면에만 진행률을 보냅니다."
        : "Send download progress only to the view that requested the file."
      : ko
        ? "연결 상태가 바뀌면 같은 이벤트를 구독한 모든 화면에 알립니다."
        : "Notify every subscribed view when connectivity changes."
    : second
      ? ko
        ? "실행할 때는 어댑터가 요청을 Rust로 보내고, 결과를 반대 방향으로 돌려줍니다."
        : "At runtime the adapter sends the request to Rust. The result travels back in reverse."
      : ko
        ? "빌드할 때 Rust에서 뽑은 스키마를 읽어 클라이언트를 만듭니다. 실제 명령은 아직 실행하지 않습니다."
        : "At build time the generator reads the Rust schema to produce the client. No command runs yet.";
  return (
    <figure className="example">
      <div className="flow-switch">
        {options.map((label, i) => (
          <button
            key={label}
            aria-pressed={second === Boolean(i)}
            onClick={() => setSecond(Boolean(i))}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flow-steps">
        {steps.map((step, i) => (
          <span key={step}>
            {i !== 0 && <ArrowRight aria-hidden size={18} />}
            <b>{step}</b>
          </span>
        ))}
      </div>
      <figcaption aria-live="polite">{caption}</figcaption>
    </figure>
  );
}
