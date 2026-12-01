import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import rust from 'highlight.js/lib/languages/rust';
import typescript from 'highlight.js/lib/languages/typescript';
import './code-sample.css';

hljs.registerLanguage('sh', bash);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('ts', typescript);

type Language = 'sh' | 'rust' | 'ts';

export function HighlightedCode({ code, language }: { code: string; language: Language }) {
  return <code className="rustra-syntax" data-language={language} dangerouslySetInnerHTML={{ __html: hljs.highlight(code, { language }).value }} />;
}

export function CodeSample({ title, code, language }: { title: string; code: string; language?: Language }) {
  return (
    <figure className="rustra-code-sample min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <figcaption className="site-mono border-b border-border bg-muted/45 px-3 py-2 text-xs font-medium text-foreground sm:px-4">{title}</figcaption>
      <pre className="site-mono overflow-x-auto px-3 py-3 text-xs leading-relaxed text-foreground [tab-size:2] sm:px-4 sm:text-sm" tabIndex={0} aria-label={title}>
        {language ? <HighlightedCode code={code} language={language} /> : <code>{code}</code>}
      </pre>
    </figure>
  );
}
