import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cargoBuild, formulaEnv } from './playground-core/cargo-build.mjs';

const site = import.meta.dir;
const out = join(site, 'out');
const target = join(site, '../target/site-playground-preview');
const wasm = join(target, 'wasm32-unknown-unknown/release/rustra_playground.wasm');
const compilePath = '/api/playground/compile';
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const noCache = { 'Cache-Control': 'no-store' };
let compiling = false;

function error(message, status) {
  return Response.json({ message }, { status, headers: noCache });
}

async function compile(request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return error('Unexpected origin', 403);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return error('Expected JSON', 415);
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object' || !('operator' in data) || !('offset' in data)) return error('Invalid formula', 400);
  const { operator, offset } = data;
  if ((operator !== 'add' && operator !== 'multiply') || typeof offset !== 'number' || !Number.isInteger(offset) || Math.abs(offset) > 999999) return error('Invalid formula', 400);
  if (compiling) return error('다른 컴파일이 진행 중입니다. 잠시 후 다시 눌러 주세요.', 429);

  compiling = true;
  try {
    const child = Bun.spawn([...cargoBuild, '--target-dir', target], {
      cwd: site,
      env: { ...process.env, ...formulaEnv(operator, offset) },
      stdout: 'ignore',
      stderr: 'pipe',
      timeout: 60_000,
    });
    const [status, log] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    if (status !== 0) return error(log.trim().slice(-6000) || 'Cargo build failed', 422);
    const bytes = await Bun.file(wasm).arrayBuffer();
    return new Response(bytes, { headers: { ...noCache, 'Content-Type': 'application/wasm' } });
  } catch (cause) {
    console.error(cause);
    return error('컴파일러를 시작하거나 WASM을 읽지 못했습니다.', 500);
  } finally {
    compiling = false;
  }
}

if (!existsSync(join(out, 'playground.html'))) throw new Error('Run bun run build first');

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.PORT ?? '5198'),
  maxRequestBodySize: 1024,
  idleTimeout: 75,
  async fetch(request) {
    const { hostname, pathname } = new URL(request.url);
    if (!localHosts.has(hostname)) return error('Local preview only', 403);
    if (pathname === compilePath) {
      if (request.method === 'GET') return Response.json({ enabled: true }, { headers: noCache });
      if (request.method === 'POST') return compile(request);
      return error('Method not allowed', 405);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    if (pathname.includes('%') || pathname.includes('..')) return new Response(null, { status: 404 });
    const relative = pathname.replace(/^\/|\/$/g, '');
    for (const candidate of relative ? [relative, `${relative}.html`, `${relative}/index.html`] : ['index.html']) {
      const file = Bun.file(join(out, candidate));
      if (await file.exists()) return new Response(request.method === 'HEAD' ? null : file, { headers: { 'Content-Type': file.type } });
    }
    return new Response(Bun.file(join(out, '404.html')), { status: 404 });
  },
});

console.log(`rustra compiler preview: ${server.url}playground`);
