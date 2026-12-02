import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'smol-toml';
import type { DoctorCheck } from './doctor-types.js';
import { check } from './doctor-support.js';

type ProfilePanic = { profile: string; strategy: string };

type ProfileInspection =
  { inspected: true; profiles: ProfilePanic[] } | { inspected: false; reason: string };

const MAX_MANIFEST_BYTES = 1024 * 1024;

export function inspectCargoProfiles(manifestPath: string): ProfileInspection {
  let stats;
  try {
    stats = statSync(manifestPath);
  } catch (error) {
    return { inspected: false, reason: describe(error) };
  }
  if (!stats.isFile()) return { inspected: false, reason: 'not a regular file' };
  if (stats.size > MAX_MANIFEST_BYTES)
    return { inspected: false, reason: `larger than ${MAX_MANIFEST_BYTES} bytes` };
  let bytes: Buffer;
  try {
    bytes = readFileSync(manifestPath);
  } catch (error) {
    return { inspected: false, reason: `cannot read: ${describe(error)}` };
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    return { inspected: false, reason: `not valid UTF-8: ${describe(error)}` };
  }
  let document: { profile?: Record<string, { panic?: unknown }> };
  try {
    document = parse(text, { integersAsBigInt: 'asNeeded' }) as typeof document;
  } catch (error) {
    return { inspected: false, reason: `TOML parse failed: ${describe(error)}` };
  }
  const profiles = Object.entries(document.profile ?? {}).flatMap(([profile, value]) =>
    typeof value?.panic === 'string' ? [{ profile, strategy: value.panic }] : [],
  );
  return { inspected: true, profiles };
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function canonicalManifestPath(manifestPath: string): string {
  try {
    return realpathSync(manifestPath);
  } catch {
    return resolve(manifestPath);
  }
}

export const PANIC_STRATEGY_CHECK_ID = 'cargo.panic_strategy';

export type WorkspaceDiscoveryFailure = { manifestPath: string; reason: string };

export function cargoPanicStrategyCheck(
  manifests: Array<string | undefined>,
  discoveryFailures: WorkspaceDiscoveryFailure[] = [],
): DoctorCheck {
  const existing = [
    ...new Set(
      manifests
        .filter((path): path is string => Boolean(path && existsSync(path)))
        .map(canonicalManifestPath),
    ),
  ];
  if (existing.length === 0 && discoveryFailures.length === 0)
    return check(
      PANIC_STRATEGY_CHECK_ID,
      'skip',
      false,
      'Skipped Cargo panic strategy because no Cargo manifest is available',
    );
  const inspected = existing.map((manifestPath) => ({
    manifestPath,
    inspection: inspectCargoProfiles(manifestPath),
  }));
  const aborts = inspected.flatMap(({ manifestPath, inspection }) =>
    inspection.inspected
      ? inspection.profiles
          .filter((entry) => entry.strategy === 'abort')
          .map((entry) => ({ manifestPath, ...entry }))
      : [],
  );
  const uninspected = [
    ...inspected.flatMap(({ manifestPath, inspection }) =>
      inspection.inspected ? [] : [{ manifestPath, reason: inspection.reason }],
    ),
    ...discoveryFailures.map((failure) => ({
      manifestPath: failure.manifestPath,
      reason: failure.reason,
    })),
  ];
  const uninspectedDetail = uninspected.map((entry) => `${entry.manifestPath}: ${entry.reason}`);
  const uninspectedFix = uninspected.map((entry) =>
    entry.reason.startsWith('workspace root not discovered')
      ? `Run cargo metadata --manifest-path ${entry.manifestPath} to locate the workspace root profile`
      : `Make ${entry.manifestPath} readable and parseable so rustra doctor can inspect it`,
  );
  if (aborts.length > 0)
    return check(
      PANIC_STRATEGY_CHECK_ID,
      'warn',
      false,
      `Cargo ${aborts.map((entry) => `[profile.${entry.profile}] in ${entry.manifestPath}`).join(', ')} set panic = "abort"`,
      [
        'Under panic = "abort" a panicking command handler aborts the host process instead of returning an `internal: panic — …` error frame (docs/safety-contract.md S1). panic = "unwind" is the Cargo default; only an explicit abort is reported.',
        uninspectedDetail.length > 0 ? `Not inspected: ${uninspectedDetail.join('; ')}` : '',
      ]
        .filter(Boolean)
        .join(' '),
      [
        ...aborts.map(
          (entry) =>
            `Remove panic = "abort" from [profile.${entry.profile}] in ${entry.manifestPath}`,
        ),
        ...uninspectedFix,
      ],
    );
  if (uninspected.length > 0)
    return check(
      PANIC_STRATEGY_CHECK_ID,
      'warn',
      false,
      `Could not inspect ${uninspected.map((entry) => entry.manifestPath).join(', ')} for panic = "abort"`,
      uninspectedDetail.join('; '),
      uninspectedFix,
    );
  return check(
    PANIC_STRATEGY_CHECK_ID,
    'pass',
    false,
    'No Cargo profile sets panic = "abort"',
    'Safety contract S1 (docs/safety-contract.md) contains handler panics with catch_unwind; the profile that builds the final host binary decides whether that holds, and only the manifests reachable from unikit.json are inspected here.',
  );
}
