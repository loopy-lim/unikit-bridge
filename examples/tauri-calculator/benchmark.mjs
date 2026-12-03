/* global Bun, Response, console, setTimeout, clearTimeout */
import { spawn } from 'node:child_process';
import { fileURLToPath, URL } from 'node:url';
import { dirname, resolve } from 'node:path';
import process from 'node:process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const defaultBinary = resolve(root, 'target/release/unikit-tauri-calculator');
const corsHeaders = {
  'access-control-allow-headers': 'content-type, x-unikit-benchmark',
  'access-control-allow-methods': 'POST, OPTIONS',
  vary: 'Origin',
};

class WaylandProtocolError extends Error {}

export async function runTauriBenchmark(options = {}) {
  const startedAt = Date.now();
  const timeoutMs =
    options.timeoutMs ?? Number(process.env.UNIKIT_TAURI_BENCH_TIMEOUT_MS ?? 60_000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 600_000) {
    throw new Error(
      'Tauri benchmark timeout must be an integer between 1000 and 600000 ms (UNIKIT_TAURI_BENCH_TIMEOUT_MS).',
    );
  }
  const env = { ...process.env, ...options.env };
  try {
    return await runAttempt(options, env, timeoutMs);
  } catch (error) {
    const remaining = timeoutMs - (Date.now() - startedAt);
    if (
      !(error instanceof WaylandProtocolError) ||
      !options.waylandFallback ||
      process.platform !== 'linux' ||
      (!env.WAYLAND_DISPLAY && env.GDK_BACKEND !== 'wayland') ||
      (env.GDK_BACKEND && env.GDK_BACKEND !== 'wayland') ||
      env.WEBKIT_DISABLE_DMABUF_RENDERER !== undefined ||
      remaining <= 0
    )
      throw error;
    console.error(`${error.message}\nRetrying once with WEBKIT_DISABLE_DMABUF_RENDERER=1`);
    const receipt = await runAttempt(
      options,
      { ...env, WEBKIT_DISABLE_DMABUF_RENDERER: '1' },
      remaining,
    );
    return {
      ...receipt,
      results: receipt.results.map((result) => ({
        ...result,
        rendererFallback: 'wayland-dmabuf-disabled',
      })),
    };
  }
}

async function runAttempt(options, env, timeoutMs) {
  const startedAt = Date.now();
  const onProgress =
    options.onProgress ??
    ((progress) =>
      console.error(
        `UNIKIT_TAURI_BENCH_PROGRESS=${JSON.stringify({ ...progress, elapsedMs: Date.now() - startedAt })}`,
      ));
  const onNativeCheckpoint =
    options.onNativeCheckpoint ??
    ((line) => console.error(`${line} elapsedMs=${Date.now() - startedAt}`));
  let resolveReceipt;
  let rejectReceipt;
  const receiptPromise = new Promise((resolveValue, rejectValue) => {
    resolveReceipt = resolveValue;
    rejectReceipt = rejectValue;
  });
  let finalReceived = false;
  let stage = 'app-launch';
  let diagnostics = '';
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: options.port ?? 19473,
    maxRequestBodySize: 100_000,
    async fetch(request) {
      const url = new URL(request.url);
      const origin = request.headers.get('origin');
      if (
        origin !== null &&
        !['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'].includes(origin)
      ) {
        return new Response('forbidden origin', { status: 403 });
      }
      const headers = origin
        ? { ...corsHeaders, 'access-control-allow-origin': origin }
        : corsHeaders;
      if (request.method === 'OPTIONS') return new Response(null, { headers });
      const contentLength = Number(request.headers.get('content-length') ?? 0);
      if (
        request.method !== 'POST' ||
        url.pathname !== '/unikit-benchmark' ||
        request.headers.get('content-type') !== 'application/json' ||
        request.headers.get('x-unikit-benchmark') !== 'receipt-v1' ||
        contentLength > 100_000
      ) {
        return new Response('not found', { status: 404, headers });
      }
      try {
        const message = await request.json();
        if (message?.type === 'progress') {
          if (
            typeof message.stage !== 'string' ||
            message.stage.length === 0 ||
            message.stage.length > 120 ||
            (message.completedCalls !== undefined &&
              (!Number.isSafeInteger(message.completedCalls) || message.completedCalls < 0)) ||
            (message.averageNs !== undefined &&
              (!Number.isFinite(message.averageNs) || message.averageNs <= 0))
          ) {
            return new Response('invalid progress', { status: 400, headers });
          }
          stage = message.stage;
          onProgress(message);
        } else {
          if (
            typeof message?.error !== 'string' &&
            (message?.results?.[0]?.name !== 'tauri-generated-webview-ipc' ||
              message.results[0].correctness !== true)
          ) {
            return new Response('invalid receipt', { status: 400, headers });
          }
          finalReceived = true;
          if (typeof message?.error === 'string')
            rejectReceipt(new Error(`Tauri WebView failed at ${stage}: ${message.error}`));
          else resolveReceipt(message);
        }
        return Response.json({ ok: true }, { headers });
      } catch {
        return new Response('invalid receipt', { status: 400, headers });
      }
    },
  });
  let app;
  let timeoutId;
  try {
    app = spawn(options.binary ?? defaultBinary, options.args ?? [], {
      cwd: options.cwd ?? root,
      env: {
        ...env,
        UNIKIT_BENCH: '1',
        UNIKIT_BENCH_RECEIPT_URL: `http://127.0.0.1:${server.port}/unikit-benchmark`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let waylandError = false;
    for (const stream of [app.stdout, app.stderr]) {
      let pendingLine = '';
      let discardLine = false;
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => {
        diagnostics = `${diagnostics}${chunk}`.slice(-4000);
        const lines = chunk.split('\n');
        const tail = lines.pop();
        for (const fragment of lines) {
          const line = discardLine ? '' : pendingLine + fragment;
          pendingLine = '';
          discardLine = false;
          if (line.length > 4000) continue;
          if (
            stream === app.stderr &&
            /^Gdk-Message: .*Error 71 \(Protocol error\) dispatching to Wayland display\.\s*$/u.test(
              line,
            )
          )
            waylandError = true;
          if (line.startsWith('UNIKIT_TAURI_BENCH_NATIVE=')) onNativeCheckpoint(line);
        }
        if (!discardLine) {
          pendingLine += tail;
          if (pendingLine.length > 4000) {
            pendingLine = '';
            discardLine = true;
          }
        }
      });
    }
    app.on('error', (error) =>
      rejectReceipt(
        new Error(`Failed to launch Tauri benchmark: ${error.message}`, { cause: error }),
      ),
    );
    app.on('close', (code, signal) => {
      if (!finalReceived) {
        const message = `Tauri app exited before receipt (code ${code}, signal ${signal ?? 'none'}, last stage ${stage}). ${diagnostics}`;
        rejectReceipt(
          code !== null && code !== 0 && waylandError
            ? new WaylandProtocolError(message)
            : new Error(message),
        );
      }
    });
    const timeout = new Promise((_, reject) => {
      timeoutId = setTimeout(
        () =>
          reject(
            new Error(
              `Tauri WebView receipt timed out after ${timeoutMs}ms (last stage ${stage}). ${diagnostics}`,
            ),
          ),
        timeoutMs,
      );
    });
    const receipt = await Promise.race([receiptPromise, timeout]);
    return receipt;
  } finally {
    clearTimeout(timeoutId);
    app?.kill();
    server.stop(true);
  }
}

if (import.meta.main) {
  const receipt = await runTauriBenchmark({
    waylandFallback: process.argv.includes('--wayland-fallback'),
  });
  console.log(`UNIKIT_HOST_BENCH_JSON=${JSON.stringify(receipt)}`);
}
