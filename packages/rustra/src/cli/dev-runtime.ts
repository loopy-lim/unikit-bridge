import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { noticePath, revisionOf } from '../dev-session.js';
import { readConfigSync } from './config.js';
import type { ResolvedDevConfig } from './dev-config.js';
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
      clear();
      const hash = sha256(schema);
      for (const binary of binaries) {
        const path = noticePath(binary);
        const tmp = `${path}.${randomUUID()}`;
        const content = JSON.stringify({ pid: process.pid, hash, revision: revisionOf(binary) });
        writeFileSync(tmp, content, { flag: 'wx' });
        renameSync(tmp, path);
        notices.set(path, content);
      }
      const generated = [
        'index.ts',
        'index.native.ts',
        'commands.ts',
        'contract.ts',
        'types.ts',
        'events.ts',
        'errors.ts',
        'devices.ts',
        'positional-facade.ts',
        'frame-registry.ts',
        'frame-codecs.ts',
        'node.ts',
        'bun.ts',
        'react-native.ts',
        'tauri.ts',
      ]
        .map((name) => resolve(config.outputPath, name))
        .filter((path) => existsSync(path));
      watch = createFileWatch(
        [...generated, ...binaries].map((path) => ({
          path,
          onChange() {
            if (!existsSync(path)) return repair(`missing ${path}`);
            if (path !== resolve(config.outputPath, 'contract.ts')) return;
            try {
              if (!readFileSync(path, 'utf8').includes(`'${hash}'`)) repair('contract mismatch');
            } catch (error) {
              console.error(`[dev] Cannot read ${path}:`, error);
            }
          },
        })),
      );
    },
  };
}
