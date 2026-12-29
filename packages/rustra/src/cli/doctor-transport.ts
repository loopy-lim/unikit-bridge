import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { cargoPackagesForManifest } from './cargo.js';
import { readConfigSync } from './config.js';
import { doctorHostSections, resolveSectionManifest } from './doctor-matrix.js';
import { check, getCargoMetadata } from './doctor-support.js';
import type { DoctorCheck, DoctorConfig, DoctorRunner } from './doctor-types.js';
import { sha256 } from './hash.js';
import { resolveHostEntries } from './host-entries.js';

function source(root: string, name: string) {
  try {
    return readFileSync(resolve(root, name), 'utf8');
  } catch {
    return '';
  }
}

function enabled(features: Record<string, string[]>, name: string) {
  const pending = new Set(['default']);
  for (const item of pending) for (const child of features[item] ?? []) pending.add(child);
  return pending.has(name);
}

export function transportChecks(
  root: string,
  config: DoctorConfig,
  runner: DoctorRunner,
): DoctorCheck[] {
  return doctorHostSections(config).map((host) => {
    const id = `transport.${host}`;
    const info = (summary: string, detail?: string) => check(id, 'pass', false, summary, detail);
    if (host === 'bun')
      return info('Bun: FFI Frame', 'Automatic batching requires the native frame batch symbol.');
    if (host === 'tauri')
      return info(
        'Tauri: IPC',
        'Automatic batching requires a verified host advertising settled-v1.',
      );
    if (host === 'node') {
      const entry = source(resolve(root, config.output ?? '.'), 'node.ts');
      const persistent = config.node?.persistent || entry.includes('persistent: true');
      if (!persistent) return info('Node: one-shot JSON (no automatic batching)');
      return info(
        `Node: persistent ${entry.includes('frameInputs:') ? 'Frame with NDJSON fallback' : 'NDJSON'}`,
        'Run rustra doctor --probe to check the trusted debug binary for Frame and automatic batching support.',
      );
    }
    const manifest = resolveSectionManifest(root, config, host);
    const metadata = manifest && getCargoMetadata(runner, manifest).metadata;
    const requested = config.reactNative?.rustPackage;
    const packages = metadata
      ? cargoPackagesForManifest(
          metadata.packages ?? [],
          manifest,
          typeof requested === 'string' ? requested : undefined,
        )
      : [];
    const pkg = packages.length === 1 ? packages[0] : undefined;
    if (!pkg)
      return check(
        id,
        'skip',
        false,
        'Cannot determine React Native profile without a unique Cargo package.',
      );
    const profile = pkg.metadata?.unikit?.['rn-profile'] ?? 'full';
    if (profile === 'full')
      return info(
        'React Native: full JSI Frame',
        'Automatic batching requires the native typed batch entry and a compatible synchronous codec.',
      );
    if (profile !== 'minimal')
      return check(id, 'fail', true, `Unknown React Native profile: ${profile}`, undefined, [
        'Set package.metadata.unikit.rn-profile to minimal or full.',
      ]);
    const chunks = enabled(pkg.features ?? {}, 'chunks');
    const dir = config.reactNative?.moduleDir;
    const header = source(
      resolve(root, typeof dir === 'string' ? dir : 'modules/unikit-bridge'),
      'StaticFrames.hpp',
    );
    const batch = header.includes('"invokeFrameBatch"')
      ? 'batch entry generated'
      : 'batch entry not found; regenerate and rebuild';
    return info(
      `React Native: minimal JSI Frame, ${chunks ? '65568' : '128'} bytes including headers, ${batch}`,
      `Public synchronous calls only. ${chunks ? 'Use forEachChunk for up to 64 KiB per chunk.' : 'Enable chunks in Cargo default features for large payloads.'} Native app capabilities require a device check.`,
    );
  });
}

export function probeNode(configPath: string): DoctorCheck {
  const id = 'transport.node.probe';
  try {
    const config = readConfigSync(configPath);
    const root = dirname(configPath);
    const output = resolve(root, config.output);
    const entry = source(output, 'node.ts');
    if (
      !config.node ||
      !(config.node.persistent || entry.includes('persistent: true')) ||
      config.node.args
    )
      return check(
        id,
        'fail',
        true,
        'The probe requires a persistent Node scaffold with standard serve arguments.',
      );
    const node = resolveHostEntries(config, configPath, output)?.node;
    if (!node) throw new Error('No Node runtime configured');
    const binary = resolve(
      realpathSync(output),
      decodeURIComponent(node.targetDirectoryUrl),
      'debug',
      node.targetName + (process.platform === 'win32' ? '.exe' : ''),
    );
    const input = ['__unikit_contract', '__unikit_capabilities']
      .map((command, id) => JSON.stringify({ id: id + 1, command, args: {} }) + '\n')
      .join('');
    const result = spawnSync(binary, ['serve'], {
      cwd: root,
      input,
      encoding: 'utf8',
      timeout: 5000,
      killSignal: 'SIGKILL',
      maxBuffer: 65536,
    });
    if (result.error) throw result.error;
    if (result.status !== 0)
      throw new Error(`Runtime exited with ${result.signal ?? result.status}`);
    const [contract, caps] = result.stdout
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line));
    const hash = sha256(readFileSync(resolve(root, config.schema), 'utf8'));
    if (
      contract?.id !== 1 ||
      contract.ok !== true ||
      contract.result !== hash ||
      !source(output, 'contract.ts').includes(`'${hash}'`)
    )
      throw new Error('Contract mismatch between runtime, schema and generated client');
    if (caps?.id !== 2 || caps.ok !== true || !caps.result)
      throw new Error('Missing runtime capabilities');
    const frame = caps.result.frame === 'mixed-v1' && entry.includes('frameInputs:');
    const batch = caps.result.autoBatch === 'settled-v1';
    return check(
      id,
      'pass',
      true,
      `Debug contract verified; ${frame ? 'Frame + NDJSON' : 'NDJSON'}; automatic batching ${batch ? 'supported' : 'unavailable'}`,
      binary,
    );
  } catch (error) {
    return check(
      id,
      'fail',
      true,
      'Node debug runtime probe failed',
      error instanceof Error ? error.message : String(error),
      ['Run rustra setup and retry rustra doctor --probe.'],
    );
  }
}
