import { randomUUID } from 'node:crypto';
import {
  lstatSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { revisionOf } from '../dev-session.js';
import { cliVersion } from './cli-runtime.js';
import { readConfigSync, type UnikitConfig } from './config.js';
import { readCargoMetadata, requireTargetDirectory } from './cargo-metadata.js';
import { sha256 } from './hash.js';
import { resolveCodegenTarget, resolveHostEntries } from './host-entries.js';
import type { GeneratedManifest } from './manifest.js';

const locks = [
  'bun.lock',
  'bun.lockb',
  'package-lock.json',
  'npm-shrinkwrap.json',
  'pnpm-lock.yaml',
  'yarn.lock',
];

function installedPackages(root: string, dependencies: string[]) {
  const packages = new Map<string, string>();
  const pending = dependencies.map((name) => ({ name, from: root }));
  for (const { name, from } of pending) {
    if (!/^(?:@[\w.-]+\/)?[\w.-]+$/.test(name) || /(^|\/)\.{1,2}$/.test(name))
      throw new Error('Invalid dependency');
    let parent = from;
    let path = join(parent, 'node_modules', name, 'package.json');
    while (!lstatSync(path, { throwIfNoEntry: false })) {
      if (from === root || parent === dirname(parent)) throw new Error('Missing dependency');
      parent = dirname(parent);
      path = join(parent, 'node_modules', name, 'package.json');
    }
    path = realpathSync(path);
    if (packages.has(path)) continue;
    if (packages.size >= 256) throw new Error('Large dependency tree');
    const text = readFileSync(path, 'utf8');
    packages.set(path, text);
    const pkg = JSON.parse(text);
    for (const child of Object.keys(pkg.dependencies ?? {})) {
      if (!Object.hasOwn(pkg.optionalDependencies ?? {}, child))
        pending.push({ name: child, from: dirname(path) });
    }
  }
  return [...packages];
}

function installKey(root: string, manager: string) {
  const pkg = readFileSync(join(root, 'package.json'), 'utf8');
  const manifest = JSON.parse(pkg);
  if (manifest.workspaces) return;
  const dependencies = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
  if (!dependencies.includes('@unikit-bridge/rustra')) return;
  const installed = installedPackages(root, dependencies);
  const inputs = locks.flatMap((name) => {
    const path = join(root, name);
    return lstatSync(path, { throwIfNoEntry: false })
      ? [[name, readFileSync(path).toString('base64')]]
      : [];
  });
  if (!inputs.length) return;
  return sha256(
    JSON.stringify([
      root,
      manager,
      pkg,
      inputs,
      installed,
      process.platform,
      process.arch,
      process.env.NODE_ENV,
    ]),
  );
}

export function currentOutput(configPath: string) {
  try {
    return generatedKey(configPath, readConfigSync(configPath));
  } catch {
    return undefined;
  }
}

function generatedKey(configPath: string, config: UnikitConfig, withProbe = false) {
  if (
    config.reactNative ||
    config.tauri ||
    config.uniffi ||
    config.scriptc ||
    config.cppOutput ||
    config.node?.rustManifest ||
    config.bun?.rustManifest ||
    (!config.node && !config.bun)
  )
    return;
  const root = dirname(configPath);
  const output = resolve(root, config.output);
  const manifest: GeneratedManifest = JSON.parse(
    readFileSync(join(output, '.unikit-generated.json'), 'utf8'),
  );
  if (
    manifest.schemaVersion !== 1 ||
    manifest.generatorVersion !== cliVersion ||
    !manifest.files.length ||
    manifest.schemaHash !== sha256(readFileSync(resolve(root, config.schema), 'utf8'))
  )
    return;
  for (const file of manifest.files) {
    if (
      !/^[\w.-]+\.ts$/.test(file.path) ||
      sha256(readFileSync(join(output, file.path), 'utf8')) !== file.sha256
    )
      return;
  }
  const target = resolveCodegenTarget(configPath, config);
  const metadata = readCargoMetadata(target.manifestPath, root);
  const directory = requireTargetDirectory(metadata);
  const probe = join(
    directory,
    'debug',
    `${target.binaryName}${process.platform === 'win32' ? '.exe' : ''}`,
  );
  return sha256(
    JSON.stringify([
      configPath,
      config,
      directory,
      metadata.packages,
      resolveHostEntries(config, configPath, output),
      withProbe ? revisionOf(probe) : undefined,
      manifest,
      process.platform,
      readFileSync(join(root, 'package.json'), 'utf8'),
    ]),
  );
}

export function startCache(configPath: string, config: UnikitConfig, manager: string) {
  const root = dirname(configPath);
  const modules = join(root, 'node_modules');
  const path = join(modules, '.rustra-start.json');
  let previous: { install?: string; generated?: string } = {};
  try {
    if (lstatSync(modules).isDirectory() && lstatSync(path).isFile())
      previous = JSON.parse(readFileSync(path, 'utf8')) ?? {};
  } catch {
    previous = {};
  }
  function generated() {
    try {
      return generatedKey(configPath, config, true);
    } catch {
      return undefined;
    }
  }
  return {
    installed() {
      try {
        return !!previous.install && previous.install === installKey(root, manager);
      } catch {
        return false;
      }
    },
    current() {
      return !!previous.generated && previous.generated === generated();
    },
    generated,
    save(snapshot: string | undefined) {
      const temporary = `${path}.${randomUUID()}`;
      try {
        if (!lstatSync(modules).isDirectory()) return;
        const install = installKey(root, manager);
        if (!install) return;
        writeFileSync(temporary, JSON.stringify({ install, generated: snapshot }), {
          flag: 'wx',
        });
        renameSync(temporary, path);
      } catch {
        if (lstatSync(temporary, { throwIfNoEntry: false })?.isFile()) unlinkSync(temporary);
      }
    },
  };
}
