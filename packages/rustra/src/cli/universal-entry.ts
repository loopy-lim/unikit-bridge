import type { HostEntries } from './host-entries.js';

type Host = 'node' | 'bun' | 'tauri' | 'react-native';

export function universalEntries(hosts: HostEntries | undefined, native: boolean) {
  const entries = new Map<string, string>();
  const reexport = (host: Host) => `export * from './${host}.js';\n`;
  const desktop = (['node', 'bun', 'tauri'] as const).filter((host) => hosts?.[host]);
  if (native && desktop.length) entries.set('index.native.ts', reexport('react-native'));
  if (desktop.length <= 1) {
    const host = desktop[0] ?? (native ? 'react-native' : undefined);
    if (host) entries.set('index.ts', reexport(host));
    return entries;
  }
  const local =
    hosts?.node && hosts.bun
      ? `return 'Bun' in globalThis ? import('./bun.js') : import('./node.js');`
      : `return import('./${hosts?.node ? 'node' : 'bun'}.js');`;
  const modules = desktop.map((host) => `typeof import('./${host}.js')`).join(' | ');
  const body = hosts?.tauri
    ? `  if ('__TAURI__' in globalThis || '__TAURI_INTERNALS__' in globalThis) return import('./tauri.js');
  if (typeof process !== 'undefined' && !(process as { browser?: boolean }).browser) {
    ${local}
  }
  return import('./tauri.js');`
    : `  ${local}`;
  entries.set(
    'index.ts',
    `export * from './commands.js';

async function loadHost(): Promise<${modules}> {
${body}
}

export const { unikit } = await loadHost();
`,
  );
  return entries;
}
