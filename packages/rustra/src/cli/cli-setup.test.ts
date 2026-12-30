import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from './cli-main.js';

test('setup is a real CLI command and reports the missing project config', async () => {
  const argv = process.argv;
  process.argv = [argv[0]!, argv[1]!, 'setup', '--config', '/missing/unikit.json'];
  try {
    await assert.rejects(main(), /Config file not found/);
  } finally {
    process.argv = argv;
  }
});

async function project(config: Record<string, unknown> = { node: {} }) {
  const root = await mkdtemp(join(tmpdir(), 'unikit-setup-test-'));
  await writeFile(
    join(root, 'unikit.json'),
    JSON.stringify({ schema: 'generated/schema.json', output: 'src/generated', ...config }),
  );
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ packageManager: 'bun@1.4.0', scripts: { demo: 'bun run src/index.ts' } }),
  );
  return root;
}

test('setup generates local workspaces before installing, builds before calling, and can be repeated', async () => {
  const { runSetup } = await import('./cli-setup.js');
  const root = await project();
  const configPath = join(root, 'unikit.json');
  const original = await readFile(join(root, 'package.json'), 'utf8');
  const steps: string[] = [];
  let generated = false;
  let installed = false;
  let built = false;
  try {
    const services = {
      preflight: () => {},
      codegen: async () => {
        generated = true;
        steps.push('generate');
      },
      native: async () => [],
      builds: () => [{ manifestPath: join(root, 'Cargo.toml'), packageName: 'app' }],
      spawn: async (command: string, args: string[], cwd: string) => {
        assert.equal(cwd, root);
        if (args[0] === 'install') {
          assert.ok(generated, 'the generated RN workspace must exist before installation');
          installed = true;
          steps.push('install');
        } else if (command === 'cargo') {
          assert.ok(generated && installed, 'runtime build must use the newly generated contract');
          built = true;
          steps.push('build');
        } else {
          assert.ok(built, 'first invocation must not use a stale runtime');
          steps.push('call');
        }
      },
    };
    await runSetup(['--config', configPath, '--run'], services);
    await runSetup(['--config', configPath, '--run'], services);
    assert.deepEqual(steps, [
      'generate',
      'install',
      'build',
      'call',
      'generate',
      'install',
      'build',
      'call',
    ]);
    assert.equal(await readFile(join(root, 'package.json'), 'utf8'), original);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('start reuse checks generated content, the Cargo probe and the package-manager lock', async () => {
  const { runSetup } = await import('./cli-setup.js');
  const { sha256 } = await import('./hash.js');
  const { cliVersion } = await import('./cli-runtime.js');
  const root = await project();
  const oldTarget = process.env.CARGO_TARGET_DIR;
  const target = join(root, 'target');
  process.env.CARGO_TARGET_DIR = target;
  try {
    const config = join(root, 'unikit.json');
    const cargo = join(root, 'Cargo.toml');
    const output = join(root, 'src/generated');
    await mkdir(output, { recursive: true });
    await mkdir(join(root, 'src/bin'));
    await writeFile(join(root, 'src/bin/rustra_cache_probe.rs'), 'fn main() {}');
    await writeFile(cargo, '[package]\nname="rustra_cache_probe"\nversion="0.1.0"\n[workspace]\n');
    await mkdir(join(target, 'debug'), { recursive: true });
    const probe = join(
      target,
      'debug',
      `rustra_cache_probe${process.platform === 'win32' ? '.exe' : ''}`,
    );
    await writeFile(probe, 'first', { flag: 'wx' });
    await mkdir(join(root, 'node_modules/@unikit-bridge/rustra'), { recursive: true });
    await writeFile(join(root, 'node_modules/@unikit-bridge/rustra/package.json'), '{}');
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        packageManager: 'bun@1.4.0',
        dependencies: { '@unikit-bridge/rustra': '*' },
        scripts: { demo: 'run' },
      }),
    );
    await writeFile(join(root, 'bun.lock'), 'one');
    const stages: string[] = [];
    let duringInstall: (() => Promise<void>) | undefined;
    async function start() {
      stages.length = 0;
      await runSetup(['--config', config, '--run', '--reuse'], {
        preflight() {},
        builds: () => [{ manifestPath: cargo, packageName: 'rustra_cache_probe' }],
        async spawn(_, args) {
          stages.push(args[0]!);
          if (args[0] === 'install') await duringInstall?.();
        },
        async codegen() {
          stages.push('generate');
          await mkdir(join(root, 'generated'), { recursive: true });
          await writeFile(join(root, 'generated/schema.json'), '{}');
          await writeFile(join(output, 'commands.ts'), 'current');
          await writeFile(
            join(output, '.unikit-generated.json'),
            JSON.stringify({
              schemaVersion: 1,
              generatorVersion: cliVersion,
              schemaHash: sha256('{}'),
              files: [{ path: 'commands.ts', sha256: sha256('current') }],
            }),
          );
        },
      });
      return stages;
    }
    assert.deepEqual(await start(), ['generate', 'install', 'build', 'run']);
    assert.deepEqual(await start(), ['build', 'run']);
    await writeFile(join(output, 'commands.ts'), 'drift');
    assert.deepEqual(await start(), ['build', 'generate', 'run']);
    await writeFile(probe, 'new generator');
    assert.deepEqual(await start(), ['build', 'generate', 'run']);
    await writeFile(join(root, 'bun.lock'), 'two');
    duringInstall = () => writeFile(probe, 'changed during installation');
    assert.deepEqual(await start(), ['generate', 'install', 'build', 'run']);
    duringInstall = undefined;
    assert.deepEqual(await start(), ['build', 'generate', 'run']);
    assert.deepEqual(await start(), ['build', 'run']);
    const moved = join(root, 'src/deeper/generated');
    await mkdir(join(root, 'src/deeper'));
    await rename(output, moved);
    await symlink(moved, output, 'junction');
    assert.deepEqual(await start(), ['build', 'generate', 'run']);
    const transitive = join(root, 'node_modules/nested-fixture');
    await mkdir(transitive);
    await writeFile(join(transitive, 'package.json'), '{}');
    await writeFile(
      join(root, 'node_modules/@unikit-bridge/rustra/package.json'),
      JSON.stringify({ dependencies: { 'nested-fixture': '*' } }),
    );
    assert.deepEqual(await start(), ['generate', 'install', 'build', 'run']);
    assert.deepEqual(await start(), ['build', 'run']);
    await rm(transitive, { recursive: true });
    assert.deepEqual(await start(), ['generate', 'install', 'build', 'run']);
  } finally {
    if (oldTarget === undefined) delete process.env.CARGO_TARGET_DIR;
    else process.env.CARGO_TARGET_DIR = oldTarget;
    await rm(root, { recursive: true, force: true });
  }
});

test('failed build stops the first call and gives the same safe retry command', async () => {
  const { runSetup } = await import('./cli-setup.js');
  const root = await project();
  const calls: string[] = [];
  try {
    await assert.rejects(
      runSetup(['--config', join(root, 'unikit.json'), '--skip-install', '--run'], {
        preflight: () => {},
        codegen: async () => {},
        native: async () => [],
        builds: () => [{ manifestPath: join(root, 'Cargo.toml'), packageName: 'app' }],
        spawn: async (command: string) => {
          calls.push(command);
          throw new Error('compiler diagnostic');
        },
      }),
      /build.*compiler diagnostic[\s\S]*rustra setup.*--skip-install.*--run/,
    );
    assert.deepEqual(calls, ['cargo']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('native-only projects reject --run before generation or install', async () => {
  const { runSetup } = await import('./cli-setup.js');
  const root = await project({ tauri: {} });
  try {
    await assert.rejects(
      runSetup(['--config', join(root, 'unikit.json'), '--run'], {
        preflight: () => assert.fail('must validate the request before any setup work'),
      }),
      /--run.*Node or Bun/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('setup refuses arbitrary package-manager executables before mutating files', async () => {
  const { runSetup } = await import('./cli-setup.js');
  const root = await project();
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ packageManager: 'custom-script@1' }),
  );
  try {
    await assert.rejects(
      runSetup(['--config', join(root, 'unikit.json')], {
        preflight: () => assert.fail('must validate package manager first'),
      }),
      /Unsupported packageManager.*bun.*npm/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a fresh RN adapter is installed before codegen, then its generated module is installed', async () => {
  const { runSetup } = await import('./cli-setup.js');
  const root = await project({ reactNative: {} });
  const steps: string[] = [];
  try {
    await runSetup(['--config', join(root, 'unikit.json')], {
      preflight: () => {},
      bootstrap: async () => true,
      codegen: async () => {
        steps.push('generate');
      },
      native: async () => {
        steps.push('native');
        return ['Launch the existing app'];
      },
      builds: () => [{ manifestPath: join(root, 'Cargo.toml'), packageName: 'app' }],
      spawn: async (command, args) => {
        steps.push(command === 'cargo' ? 'build' : args[0]!);
      },
    });
    assert.deepEqual(steps, ['install', 'generate', 'native', 'install', 'build']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('setup rebuilds a distinct runtime crate and deduplicates shared generator/runtime crates', async () => {
  const { resolveSetupBuilds } = await import('./setup-builds.js');
  const root = await project();
  try {
    for (const [directory, name] of [
      [root, 'core'],
      [join(root, 'runtime'), 'runtime'],
    ] as const) {
      await mkdir(join(directory, 'src/bin'), { recursive: true });
      await writeFile(
        join(directory, 'Cargo.toml'),
        `[package]\nname="${name}"\nversion="0.1.0"\nedition="2021"\n[workspace]\n`,
      );
      await writeFile(join(directory, 'src/main.rs'), 'fn main() {}');
      await writeFile(join(directory, 'src/bin/generate.rs'), 'fn main() {}');
    }
    const base = { schema: 'schema.json', output: 'generated' };
    const configPath = join(root, 'unikit.json');
    assert.equal(resolveSetupBuilds(configPath, { ...base, node: {} }).length, 1);
    const builds = resolveSetupBuilds(configPath, {
      ...base,
      node: { rustManifest: 'runtime/Cargo.toml' },
    });
    assert.deepEqual(
      builds.map((build) => build.packageName),
      ['core', 'runtime'],
    );
    assert.equal(builds[1]!.manifestPath, join(root, 'runtime/Cargo.toml'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('setup checks the Tauri toolchain before bootstrapping the project', async () => {
  const { checkSetupTools } = await import('./cli-setup.js');
  assert.throws(
    () =>
      checkSetupTools(
        '/project/unikit.json',
        { schema: 'schema.json', output: 'generated', tauri: {} },
        'bun',
        false,
        (command) => ({ ok: true, stdout: command === 'rustc' ? 'rustc 1.91.0' : '', stderr: '' }),
      ),
    /Rust 1\.92 or newer is required for Tauri/,
  );
});

test('core setup does not require mobile CMake or C++ tools before explicit native preparation', async () => {
  const { checkSetupTools } = await import('./cli-setup.js');
  const commands: string[] = [];
  assert.doesNotThrow(() =>
    checkSetupTools(
      '/project/unikit.json',
      {
        schema: 'schema.json',
        output: 'generated',
        reactNative: {},
      },
      'bun',
      true,
      (command) => {
        commands.push(command);
        return {
          ok: ['rustc', 'cargo', 'bun'].includes(command),
          stdout: command === 'rustc' ? 'rustc 1.98.0' : command === 'bun' ? '1.4.1' : '1.0.0',
          stderr: '',
        };
      },
    ),
  );
  assert.ok(!commands.includes('cmake') && !commands.includes('c++'));
});

test('RN setup selects the same static library from a virtual workspace as codegen', async () => {
  const { resolveSetupBuilds } = await import('./setup-builds.js');
  const root = await project({ reactNative: {} });
  const write = async (name: string, body: string) => {
    const { dirname } = await import('node:path');
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), body);
  };
  try {
    await write('Cargo.toml', '[workspace]\nmembers=["schema","mobile"]\nresolver="2"\n');
    await write(
      'schema/Cargo.toml',
      '[package]\nname="schema-probe"\nversion="0.1.0"\nedition="2021"\n',
    );
    await write('schema/src/bin/generate.rs', 'fn main() {}');
    await write(
      'mobile/Cargo.toml',
      '[package]\nname="mobile-core"\nversion="0.1.0"\nedition="2021"\n[lib]\ncrate-type=["rlib","staticlib"]\n',
    );
    await write('mobile/src/lib.rs', 'pub fn value() -> u8 { 1 }');
    const builds = resolveSetupBuilds(join(root, 'unikit.json'), {
      schema: 'schema.json',
      output: 'generated',
      codegen: { rustManifest: 'schema/Cargo.toml' },
      reactNative: { rustManifest: 'Cargo.toml' },
    });
    assert.deepEqual(
      builds.map((build) => build.packageName),
      ['schema-probe', 'mobile-core'],
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('setup keeps the selected Cargo invocation directory for a separate RN core', async () => {
  const { runSetup } = await import('./cli-setup.js');
  const root = await project({ reactNative: {} });
  const core = join(root, 'native-core');
  try {
    await runSetup(['--config', join(root, 'unikit.json'), '--skip-install'], {
      preflight: () => {},
      codegen: async () => {},
      native: async () => [],
      builds: () => [{ manifestPath: join(core, 'Cargo.toml'), packageName: 'mobile', cwd: core }],
      spawn: async (_command, _args, cwd) => {
        assert.equal(cwd, core);
      },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('setup respects an existing package-manager lockfile when packageManager is omitted', async () => {
  const { runSetup } = await import('./cli-setup.js');
  const root = await project();
  await writeFile(join(root, 'package.json'), '{}');
  await writeFile(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9');
  const commands: string[] = [];
  try {
    await runSetup(['--config', join(root, 'unikit.json')], {
      preflight: () => {},
      codegen: async () => {},
      native: async () => [],
      builds: () => [],
      spawn: async (command) => {
        commands.push(command);
      },
    });
    assert.deepEqual(commands, ['pnpm']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
