const drawings = [
  <g key="terminal">
    <rect x="9" y="13" width="78" height="57" rx="7" />
    <path d="M9 26h78M16 20h1m5 0h1m5 0h1" />
    <path d="m23 37 11 10-11 10m19-1h18" strokeWidth="3" />
  </g>,
  <g key="mobile">
    <rect x="28" y="5" width="40" height="74" rx="9" />
    <path d="M42 11h12M42 73h12M22 22v9m0 6v4m52-14v12" />
    <path d="m48 26 13 7v15l-13 8-13-8V33Z" fill="currentColor" fillOpacity=".12" />
    <path d="m35 33 13 8 13-8M48 41v15" />
  </g>,
  <g key="desktop">
    <rect x="7" y="10" width="82" height="52" rx="5" />
    <path d="M7 53h82M42 62l-3 10m15-10 3 10M31 73h34" />
    <rect x="22" y="19" width="39" height="25" rx="3" />
    <rect x="38" y="26" width="35" height="22" rx="3" fill="var(--color-background)" />
    <path d="M38 32h35m-29 6h21m-21 5h12" />
  </g>,
];

export function PathArt({ index }: { index: number }) {
  return (
    <svg
      aria-hidden="true"
      className="path-art"
      viewBox="0 0 96 84"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {drawings[index]}
    </svg>
  );
}
