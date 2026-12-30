#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordBenchmarkEnvironment } from './benchmark-environment.mjs';

const devBenches = ['tier_compare', 'type_scaling', 'dynamic_registry'];
const releaseBenches = ['complex_route', 'tree_route', 'function_dispatch'];
const benches = [...devBenches, ...releaseBenches];

function git(repository, args) {
  return execFileSync('git', args, {
    cwd: repository,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

export function validateComparisonRequest(repository, env = process.env) {
  const reference = env.COMPARISON_REF ?? '';
  if (!reference) return undefined;
  if (env.BOOTSTRAP_BASELINE === 'true') {
    throw new Error('Cannot combine comparison_ref with bootstrap_baseline=true.');
  }
  if (!/^[0-9a-fA-F]{40}$/.test(reference)) {
    throw new Error(
      'comparison_ref must be exactly 40 hexadecimal characters, an existing Git commit SHA.',
    );
  }
  const comparison = reference.toLowerCase();
  try {
    if (git(repository, ['cat-file', '-t', comparison]) !== 'commit')
      throw new Error('not a commit');
  } catch {
    throw new Error(
      'comparison_ref must identify an existing Git commit; use a full-history checkout.',
    );
  }
  const candidate = git(repository, ['rev-parse', 'HEAD']);
  try {
    if (comparison === candidate) throw new Error('same commit');
    git(repository, ['merge-base', '--is-ancestor', comparison, candidate]);
  } catch {
    throw new Error('comparison_ref must be a strict ancestor of the candidate HEAD.');
  }
  return { comparison, candidate };
}

function runCargo(repository, target, args, logPath, env) {
  console.log(`cargo ${args.join(' ')} (${repository})`);
  return new Promise((resolveRun, rejectRun) => {
    const log = createWriteStream(logPath);
    let outputError;
    log.on('error', (error) => {
      outputError = error;
      child.kill();
    });
    const child = spawn('cargo', args, {
      cwd: repository,
      env: { ...env, CARGO_TARGET_DIR: target, RUSTUP_TOOLCHAIN: '1.95.0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let spawnError;
    child.on('error', (error) => {
      spawnError = error;
    });
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      log.write(chunk);
    });
    child.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
      log.write(chunk);
    });
    // close includes the final stdout/stderr chunks, unlike the exit event.
    child.on('close', (code, signal) => {
      log.end(() => {
        if (spawnError || outputError) rejectRun(spawnError ?? outputError);
        else if (code !== 0)
          rejectRun(
            new Error(
              `cargo ${args.join(' ')} exited with code ${code} (signal ${signal ?? 'none'}).`,
            ),
          );
        else resolveRun();
      });
    });
  });
}

async function listCases(source, target, args, log, env) {
  await runCargo(source, target, [...args, '--', '--list'], log, env);
  const names = (await readFile(log, 'utf8'))
    .split(/\r?\n/)
    .filter((line) => line.endsWith(': benchmark'))
    .map((line) => line.slice(0, -': benchmark'.length))
    .sort();
  if (
    !names.length ||
    new Set(names).size !== names.length ||
    names.some((name) => !name || name.startsWith('-'))
  ) {
    throw new Error(`Invalid Criterion case list: ${log}`);
  }
  return names;
}

async function routes(root, kind, dir = '') {
  const found = [];
  for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const child = join(dir, entry.name);
    if (entry.name === kind && (await readdir(join(root, child))).includes('estimates.json')) {
      found.push(dir);
    } else found.push(...(await routes(root, kind, child)));
  }
  return found.sort();
}

export async function prepareComparison(repository, request, env = process.env) {
  const temporaryRoot = env.RUNNER_TEMP ?? tmpdir();
  await mkdir(temporaryRoot, { recursive: true });
  const directory = await mkdtemp(join(temporaryRoot, 'unikit-benchmark-comparison-'));
  const oldRepository = join(directory, 'old-source');
  const oldTarget = join(directory, 'old-target');
  const candidateTarget = join(repository, 'target');
  const diagnostics = join(candidateTarget, 'criterion', 'comparison');
  await mkdir(diagnostics, { recursive: true });
  const receipt = {
    schemaVersion: 1,
    comparisonSha: request.comparison,
    candidateSha: request.candidate,
    rustToolchain: '1.95.0',
    benches,
    stage: 'checkout',
    baselineInstalled: false,
  };
  const checkpoint = async (stage) => {
    receipt.stage = stage;
    await writeFile(join(diagnostics, 'comparison.json'), JSON.stringify(receipt, null, 2) + '\n');
  };
  let checkoutCreated = false;
  try {
    await checkpoint('checkout');
    git(repository, ['worktree', 'add', '--detach', oldRepository, request.comparison]);
    checkoutCreated = true;

    // Build both profiles of BOTH revisions before collecting any timing. A separate
    // target per revision prevents reuse of a candidate executable as the old baseline.
    for (const [revision, source, target] of [
      ['old', oldRepository, oldTarget],
      ['candidate', repository, candidateTarget],
    ]) {
      await checkpoint(`build-${revision}`);
      for (const [profile, group] of [
        ['dev', devBenches],
        ['release', releaseBenches],
      ]) {
        const args = [
          'bench',
          '-p',
          'unikit-bridge',
          ...(profile === 'dev' ? ['--profile', 'dev'] : []),
          '--no-run',
        ];
        for (const bench of group) args.push('--bench', bench);
        await runCargo(
          source,
          target,
          args,
          join(diagnostics, `build-${revision}-${profile}.log`),
          env,
        );
      }
    }

    const oldCriterion = join(directory, 'results');
    const runner = env.CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_RUNNER;
    receipt.runner = runner ?? null;
    for (const bench of benches) {
      const common = [
        'bench',
        '-p',
        'unikit-bridge',
        ...(devBenches.includes(bench) ? ['--profile', 'dev'] : []),
        '--bench',
        bench,
      ];
      const names = await listCases(
        oldRepository,
        oldTarget,
        common,
        join(diagnostics, `list-old-${bench}.log`),
        env,
      );
      const candidateNames = await listCases(
        repository,
        candidateTarget,
        common,
        join(diagnostics, `list-candidate-${bench}.log`),
        env,
      );
      if (JSON.stringify(names) !== JSON.stringify(candidateNames))
        throw new Error(`Criterion case mismatch for ${bench}`);
      for (const [index, name] of names.entries()) {
        const id = `${bench}-${index}`;
        const pair = join(directory, `pair-${id}`);
        const pairedEnv = { ...env, CRITERION_HOME: pair };
        const args = [...common, '--', '--exact', name];
        await checkpoint(`measure-old-${name}`);
        await runCargo(
          oldRepository,
          oldTarget,
          args,
          join(diagnostics, `old-${id}.log`),
          pairedEnv,
        );
        const expected = await routes(pair, 'base');
        if (expected.length !== 1) throw new Error(`Expected exactly one baseline for ${name}`);
        for (const route of expected) {
          for (const kind of ['new', 'change'])
            await rm(join(pair, route, kind), { recursive: true, force: true });
        }
        await checkpoint(`measure-candidate-${name}`);
        await runCargo(
          repository,
          candidateTarget,
          args,
          join(diagnostics, `candidate-${id}.log`),
          pairedEnv,
        );
        for (const kind of ['new', 'change']) {
          if (JSON.stringify(await routes(pair, kind)) !== JSON.stringify(expected)) {
            throw new Error(`Incomplete ${kind} measurements for ${bench}`);
          }
        }
        for (const route of expected) {
          await cp(join(pair, route), join(oldCriterion, route), {
            recursive: true,
            force: false,
            errorOnExist: true,
          });
        }
      }
    }
    await recordBenchmarkEnvironment(oldCriterion, { ...env, GITHUB_SHA: request.comparison });
    await checkpoint('install-baseline');
    // Partial old builds/measurements never enter the candidate Criterion tree.
    await cp(oldCriterion, join(candidateTarget, 'criterion'), { recursive: true });
    receipt.baselineInstalled = true;
    await checkpoint('paired-measurements-complete');
    console.log(
      `Same-runner baseline ${request.comparison} is ready; candidate ${request.candidate} must pass the unchanged regression gate.`,
    );
    return receipt;
  } catch (error) {
    receipt.error = error.message;
    await checkpoint(`failed-${receipt.stage}`);
    throw error;
  } finally {
    if (checkoutCreated) git(repository, ['worktree', 'remove', '--force', oldRepository]);
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) {
  try {
    const repository = process.cwd();
    const request = validateComparisonRequest(repository);
    if (request && !process.argv.includes('--validate-only'))
      await prepareComparison(repository, request);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
