export function BridgeArt({ a, b }: { a: number; b: number }) {
  return (
    <svg
      viewBox="0 0 700 530"
      fill="none"
      stroke="#14192c"
      strokeWidth="2.6"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <defs>
        <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
          <rect width="4" height="4" fill="#c8d6ff" stroke="none" />
          <path d="M0 0v4" strokeWidth="1.5" />
        </pattern>
        <pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".9" fill="#3354aa" stroke="none" />
        </pattern>
        <g id="frame">
          <rect x="-10" y="8" width="264" height="192" rx="14" fill="url(#hatch)" />
          <rect width="264" height="192" rx="14" fill="white" />
          <path d="M0 40h264" />
          <circle cx="18" cy="20" r="4" fill="#3056f5" />
          <circle cx="34" cy="20" r="4" />
          <circle cx="50" cy="20" r="4" />
        </g>
        <path id="flash" fill="#3056f5" stroke="none" d="M0-19 5-5 18 0 5 5 0 19-5 5-18 0-5-5Z" />
      </defs>
      <path
        className="route"
        stroke="#345cff"
        strokeDasharray="5 7"
        d="m102 152-51 24q-32 14 0 28l499 217q22 9 45-2l52-25q22-11 0-22L220 191m-106 71-65 29q-26 12 0 25l338 147q23 10 48-2l147-66"
      />
      <use href="#flash" x="58" y="251" />
      <use href="#flash" x="565" y="104" />
      <use href="#flash" transform="translate(588 130) scale(.5)" />
      <path
        fill="url(#dots)"
        stroke="none"
        d="m58 255 275 113 66-35-267-115zm280 188 267-102 65 35-264 108z"
      />
      <g fontFamily="monospace" fontWeight="bold">
        <g transform="translate(88 41) skewY(18)">
          <use href="#frame" />
          <text x="90" y="27" fontSize="18" stroke="none" fill="#14192c">
            lib.rs
          </text>
          <rect x="18" y="60" width="228" height="112" rx="8" fill="#3056f5" />
          <g fill="white" fontSize="19" stroke="none">
            <text x="32" y="96">
              add_numbers
            </text>
            <text x="32" y="139" fontSize="32">
              {a} + {b}
            </text>
          </g>
        </g>
        <g transform="translate(382 247) skewY(-17)">
          <use href="#frame" />
          <text x="90" y="27" fontSize="18" stroke="none" fill="#14192c">
            app.ts
          </text>
          <text x="132" y="84" textAnchor="middle" fontSize="18" stroke="none" fill="#14192c">
            {'addNumbers({a,b})'}
          </text>
          <rect x="25" y="104" width="214" height="65" rx="9" fill="#e6eeff" />
          <text x="132" y="150" fontSize="39" textAnchor="middle" fill="#2443df" stroke="none">
            {a + b}
          </text>
        </g>
      </g>
      <g transform="translate(370 61) scale(3.2)">
        <path fill="url(#dots)" stroke="none" d="M0 35 23 22l23 12-23 14z" />
        <path fill="#142d9d" strokeWidth=".7" d="m2 14 22-12 22 12v20l-10 6V27L24 20l-12 7v13L2 34Z" />
        <path fill="#779cff" strokeWidth=".7" d="M2 14 24 2l22 12-22 12z" />
        <path fill="#3056f5" strokeWidth=".7" d="m2 14 22 12v20l-8-4V31l-7-4v11l-7-4z" />
        <path fill="#2040ce" strokeWidth=".7" d="m24 26 22-12v20l-8 4V27l-7 4v11l-7 4Z" />
        <path d="m14 14 5-3m16 3-5 3m-5-7-2 8" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
      </g>
      <g className="pointer" transform="translate(560 343) rotate(-10)">
        <path fill="white" strokeWidth="3.5" d="M0 0 52 37 31 39l13 25-13 6-13-27L4 58Z" />
      </g>
    </svg>
  );
}
