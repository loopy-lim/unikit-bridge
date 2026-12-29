import { readFileSync, statSync } from 'node:fs';
import { basename, dirname } from 'node:path';

type Notice = { pid: number; hash: string; revision: string };
export const noticePath = (artifact: string) => `${artifact}.unikit-dev.json`;

export function revisionOf(artifact: string) {
  const stat = statSync(artifact, { bigint: true });
  return `${stat.ino}:${stat.size}:${stat.mtimeNs}`;
}

function readNotice(artifact: string): Notice | undefined {
  try {
    const notice = JSON.parse(readFileSync(noticePath(artifact), 'utf8')) as Notice;
    if (
      !Number.isSafeInteger(notice.pid) ||
      notice.pid < 1 ||
      typeof notice.hash !== 'string' ||
      notice.revision !== revisionOf(artifact)
    )
      return;
    process.kill(notice.pid, 0);
    return notice;
  } catch {
    return;
  }
}

export function devSession(candidates: readonly string[] | undefined, hash: string | undefined) {
  if (!hash || process.env.NODE_ENV === 'production') return;
  const artifact = candidates?.find((path) => basename(dirname(path)) === 'debug');
  if (!artifact) return;
  const initial = readNotice(artifact);
  let active = initial?.hash === hash;
  let failed = false;
  return {
    track<T>(initialize: () => Promise<T>) {
      return async () => {
        failed = false;
        try {
          return await initialize();
        } catch (error) {
          failed = true;
          throw error;
        }
      };
    },
    artifact,
    get active() {
      return active;
    },
    listen(
      bootstrap: { readonly state: string; reload(): Promise<void> },
      recover: () => Promise<void>,
    ) {
      let revision = active ? initial?.revision : undefined;
      let busy = false;
      const timer = setInterval(() => {
        if (busy || (bootstrap.state !== 'ready' && !failed)) return;
        const next = readNotice(artifact);
        if (!next || next.revision === revision) return;
        revision = next.revision;
        if (next.hash !== hash) {
          console.warn(
            '[unikit] Rust contract changed. Restart the app to load regenerated types and commands.',
          );
          return;
        }
        active = true;
        busy = true;
        void (failed ? recover() : bootstrap.reload())
          .then(
            () => console.log('[unikit] Reconnected to rebuilt Rust runtime.'),
            (error: unknown) =>
              console.error(
                '[unikit] Reload failed. Restart the app; no calls were replayed.',
                error,
              ),
          )
          .finally(() => {
            busy = false;
          });
      }, 250);
      timer.unref();
      return () => clearInterval(timer);
    },
  };
}
