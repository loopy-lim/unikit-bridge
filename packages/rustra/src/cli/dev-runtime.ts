import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { noticePath, revisionOf } from '../dev-session.js';
import { readConfigSync } from './config.js';
import type { ResolvedDevConfig } from './dev-config.js';
import { recordedFiles } from './dev-generated-inputs.js';
import { sha256 } from './hash.js';
import { resolveHostEntries } from './host-entries.js';
import { spawnInherit } from './process.js';
import { createFileWatch, type WatchHandle } from './watch.js';

export async function buildDevRuntime(config: ResolvedDevConfig, signal: AbortSignal) {
  for (const build of config.nativeBuilds) {
    signal.throwIfAborted();
    await spawnInherit(
      'cargo',
      ['build', '--manifest-path', build.manifestPath, '--package', build.packageName],
      build.cwd ?? config.root,
      { signal, progressLabel: `Dev runtime (${build.packageName})` },
    );
  }
}

function artifacts(configPath: string, config: ResolvedDevConfig) {
  if (!config.nativeBuilds.length) return [];
  const entries = resolveHostEntries(readConfigSync(configPath), configPath, config.outputPath);
  const files: string[] = [];
  const { platform } = process;
  if (entries?.node) {
    const { targetDirectoryUrl, targetName } = entries.node;
    files.push(
      resolve(
        config.outputPath,
        decodeURIComponent(targetDirectoryUrl),
        'debug',
        `${targetName}${platform === 'win32' ? '.exe' : ''}`,
      ),
    );
  }
  if (entries?.bun) {
    const { targetDirectoryUrl, targetName } = entries.bun;
    const suffix = platform === 'darwin' ? 'dylib' : platform === 'win32' ? 'dll' : 'so';
    files.push(
      resolve(
        config.outputPath,
        decodeURIComponent(targetDirectoryUrl),
        'debug',
        `${platform === 'win32' ? '' : 'lib'}${targetName}.${suffix}`,
      ),
    );
  }
  return files.filter((path) => existsSync(path));
}

export function createDevPublication(configPath: string, repair: (reason: string) => void) {
  let watch: WatchHandle | undefined;
  const notices = new Map<string, string>();
  function clear() {
    watch?.dispose();
    for (const [path, content] of notices) {
      try {
        if (readFileSync(path, 'utf8') === content) unlinkSync(path);
      } catch {
        continue;
      }
    }
    notices.clear();
  }
  return {
    dispose: clear,
    publish(config: ResolvedDevConfig, schema: string) {
      const binaries = artifacts(configPath, config);
      const hash = sha256(schema);
      const contract = resolve(config.outputPath, 'contract.ts');
      const generated = recordedFiles(config.outputPath).filter(
        (path) => dirname(path) === config.outputPath && path.endsWith('.ts'),
      );
      const issue = (path: string) => {
        if (!existsSync(path)) return `missing ${path}`;
        if (path !== contract) return;
        try {
          return readFileSync(path, 'utf8').includes(`'${hash}'`) ? undefined : 'contract mismatch';
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return `missing ${path}`;
          throw error;
        }
      };
      const paths = new Set([contract, ...generated, ...binaries]);
      clear();
      watch = createFileWatch(
        Array.from(paths, (path) => ({
          path,
          onChange() {
            try {
              const reason = issue(path);
              if (reason) repair(reason);
            } catch (error) {
              console.error(`[dev] Cannot read ${path}:`, error);
            }
          },
        })),
      );
      for (const path of paths) {
        const reason = issue(path);
        if (reason) return reason;
      }
      for (const binary of binaries) {
        const path = noticePath(binary);
        const tmp = `${path}.${randomUUID()}`;
        const content = JSON.stringify({ pid: process.pid, hash, revision: revisionOf(binary) });
        writeFileSync(tmp, content, { flag: 'wx' });
        renameSync(tmp, path);
        notices.set(path, content);
      }
      return undefined;
    },
  };
}
