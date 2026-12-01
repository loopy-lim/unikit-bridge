'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@unikit-bridge/ui';
import './family-hero.css';

type Route = { id: string; label: string; outputs: readonly [string, string] };

type FamilyFlowProps = {
  title: string;
  replayLabel: string;
  routesLabel: string;
  file: string;
  code: ReactNode;
  build: string;
  routes: readonly [Route, ...Route[]];
} & (
  | { presentation: 'preview'; renderPreview: (route: Route) => ReactNode }
  | { presentation: 'exchange' | 'artifacts'; renderPreview?: never }
);

const branch = ['M200 0 V14 H100 V28', 'M200 0 V14 H300 V28'] as const;

export function FamilyFlow({ presentation, renderPreview, title, replayLabel, routesLabel, file, code, build, routes }: FamilyFlowProps) {
  const stage = useRef<HTMLElement>(null);
  const [play, setPlay] = useState(false);
  const [replay, setReplay] = useState(0);
  const [selection, setSelection] = useState(routes[0].id);
  const route = routes.find(item => item.id === selection) ?? routes[0];

  useEffect(() => {
    const node = stage.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < 0.55) return;
      setPlay(true);
      observer.disconnect();
    }, { threshold: 0.55 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={stage} aria-label={title} data-play={play} data-presentation={presentation} className="family-stage min-w-0 rounded-xl border border-border bg-card">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 sm:px-5">
        <h2 className="text-sm font-semibold">{title}</h2>
        <button type="button" className="family-replay inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs hover:bg-accent" onClick={() => { setPlay(true); setReplay(value => value + 1); }}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11a9 9 0 1 1 2.7 7M3 5v6h6" /></svg>
          {replayLabel}
        </button>
      </header>
      <Tabs value={selection} onValueChange={value => { setSelection(value); setPlay(true); }} className="gap-0">
        <TabsList aria-label={routesLabel} className="family-tabs mx-4 mt-3 h-auto! gap-0.5 p-1 sm:mx-5">
          {routes.map(route => <TabsTrigger key={route.id} value={route.id} className="family-tab min-h-9 min-w-0 cursor-pointer px-1 text-xs sm:text-sm">{route.label}</TabsTrigger>)}
        </TabsList>
        <TabsContent value={route.id} className="px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
          <div key={`${route.id}-${replay}`} className="family-diagram">
            <div className="family-source w-full rounded-lg border border-border bg-muted p-3">
              <span className="family-mono text-xs text-muted-foreground">{file}</span>
              <pre className="family-mono mt-1.5 whitespace-pre-wrap text-xs leading-relaxed sm:text-sm">{code}</pre>
            </div>
            <span className="family-stem" aria-hidden="true" />
            <div className="family-build family-mono">{build}</div>
            {presentation === 'preview' ? (
              <>
                <span className="family-stem family-stem-result" aria-hidden="true" />
                <div className="family-preview">{renderPreview(route)}</div>
              </>
            ) : (
              <>
                {presentation === 'artifacts' ? (
                  <svg className="family-fork" viewBox="0 0 400 28" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M200 0 V14 H100 V28 M200 14 H300 V28" />
                    {branch.map(path => <path key={path} d={path} pathLength="1" />)}
                  </svg>
                ) : <span className="family-stem family-stem-result" aria-hidden="true" />}
                <div className="family-results">
                  <span className="family-output">{route.outputs[0]}</span>
                  {presentation === 'exchange' && (
                    <svg className="family-exchange" viewBox="0 0 48 28" fill="none" stroke="currentColor" aria-hidden="true">
                      <path d="M2 9H45m-5-5 5 5-5 5M46 20H3m5-5-5 5 5 5" />
                      <path d="M2 9H45m-5-5 5 5-5 5" pathLength="1" />
                      <path d="M46 20H3m5-5-5 5 5 5" pathLength="1" />
                    </svg>
                  )}
                  <span className="family-output">{route.outputs[1]}</span>
                </div>
              </>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}
