import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseCliArgs } from './cli-arg-parser.js';
import { cliManifest, cliVersion } from './cli-runtime.js';
import { useMinimalBridge } from './react-native-minimal.js';
import { runSetup } from './cli-setup.js';
import { acceptsDependency } from './dependencies.js';
import { UsageError } from './cli-usage-error.js';
import {
  INIT_CONFIG_SCHEMA_PATH,
  renderInitProjectFiles,
  templateVersions,
} from './init-template.js';

const hosts = ['node', 'bun', 'react-native', 'tauri'] as const;
type Host = (typeof hosts)[number];
type Manifest = {
  packageManager?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function selectHost(root: string, manifest: Manifest, requested?: string): Host {
  if (requested !== undefined) {
    const host = hosts.find((name) => name === requested);
    if (!host) throw new UsageError(`Use --host ${hosts.join('|')}`);
    return host;
  }
  const deps = { ...manifest.devDependencies, ...manifest.dependencies };
  const tauri =
    '@tauri-apps/api' in deps ||
    '@tauri-apps/cli' in deps ||
    existsSync(resolve(root, 'src-tauri/Cargo.toml'));
  const mobile = 'expo' in deps || 'react-native' in deps;
  if (mobile && tauri) throw new UsageError('Both Tauri and React Native detected; select --host.');
  if (tauri) return 'tauri';
  if (mobile) return 'react-native';
  if (manifest.packageManager) return manifest.packageManager.startsWith('bun@') ? 'bun' : 'node';
  return ['bun.lock', 'bun.lockb'].some((name) => existsSync(resolve(root, name))) ? 'bun' : 'node';
}

function plan(root: string, requested?: string, profile?: string) {
  const path = resolve(root, 'package.json');
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.nlink !== 1)
    throw new Error('Run rustra add next to a regular package.json.');
  const original = readFileSync(path, 'utf8');
  const manifest = JSON.parse(original) as Manifest;
  for (const object of [
    manifest,
    manifest?.scripts,
    manifest?.dependencies,
    manifest?.devDependencies,
  ]) {
    if (object !== undefined && (!object || typeof object !== 'object' || Array.isArray(object)))
      throw new Error('Expected package.json, scripts and dependencies to be objects.');
  }
  if (manifest.packageManager !== undefined && typeof manifest.packageManager !== 'string')
    throw new UsageError('Expected package.json packageManager to be a string.');
  const host = selectHost(root, manifest, requested);
  const reactNative = host === 'react-native';
  const minimal = useMinimalBridge(reactNative, profile);
  const native = reactNative ? 'modules' : host === 'tauri' ? 'src-tauri' : undefined;
  for (const dir of ['src', native, host === 'tauri' ? 'src-tauri/src' : undefined]) {
    if (!dir) continue;
    const entry = lstatSync(resolve(root, dir), { throwIfNoEntry: false });
    if (entry && !entry.isDirectory()) throw new Error(`Expected a regular directory at ${dir}`);
  }
  const reserved = ['unikit', 'unikit.json', 'src/generated'];
  if (reactNative) reserved.push('modules/unikit-bridge');
  if (host === 'tauri') {
    reserved.push('src-tauri/src/unikit_setup.rs');
    for (const file of ['src-tauri/Cargo.toml', 'src-tauri/tauri.conf.json']) {
      if (!lstatSync(resolve(root, file), { throwIfNoEntry: false })?.isFile())
        throw new Error(`Tauri setup requires a regular ${file}`);
    }
  }
  for (const name of reserved) {
    if (lstatSync(resolve(root, name), { throwIfNoEntry: false }))
      throw new Error(
        `Refusing to overwrite ${name}. Use rustra setup for an existing Unikit project.`,
      );
  }
  const { npmRange, cargoRange } = cliManifest.unikitTemplate;
  const files = renderInitProjectFiles(templateVersions(cliVersion, npmRange, cargoRange), {
    bun: host === 'bun',
    reactNative,
    fullReactNative: !minimal,
  });
  const rustManifest = './unikit/Cargo.toml';
  const config = {
    $schema: INIT_CONFIG_SCHEMA_PATH,
    schema: './unikit/generated/schema.json',
    output: './src/generated',
    codegen: { rustManifest },
    [reactNative ? 'reactNative' : host]: reactNative
      ? { rustManifest }
      : host === 'node'
        ? { persistent: true }
        : {},
  };
  const scripts = {
    'unikit:setup': 'rustra setup',
    'unikit:dev': 'rustra dev --config unikit.json',
  };
  manifest.scripts ??= {};
  for (const [name, script] of Object.entries(scripts)) {
    if (name in manifest.scripts && manifest.scripts[name] !== script)
      throw new Error(`Refusing to replace package.json script ${name}`);
    manifest.scripts[name] = script;
  }
  const dependency = '@unikit-bridge/rustra';
  const existing = manifest.dependencies?.[dependency] ?? manifest.devDependencies?.[dependency];
  if (existing === undefined) (manifest.dependencies ??= {})[dependency] = npmRange;
  else if (typeof existing !== 'string' || !acceptsDependency(existing, npmRange))
    throw new UsageError(`Align ${dependency} with ${npmRange} before running rustra add.`);
  const additions = new Map([
    ['unikit/Cargo.toml', files.cargoToml],
    ['unikit/src/main.rs', files.mainRs],
    [
      'unikit/src/lib.rs',
      minimal
        ? files.libRs
        : `${files.libRs}\n#[unikit::export(query)]\nfn greet(name: String) -> String {\n    format!("Hello, {name}!")\n}\n`,
    ],
    ['unikit/src/bin/generate.rs', files.generateRs],
    ['unikit/.gitignore', '/target/\n'],
    ['unikit.json', JSON.stringify(config, null, 2) + '\n'],
  ]);
  for (const [path, body] of Object.entries(files.extraRust ?? {}))
    additions.set(`unikit/${path}`, body);
  const changes = [
    ...additions.keys(),
    `package.json: ${Object.keys(scripts).join(', ')}, ${dependency}@${existing ?? npmRange}`,
  ];
  return {
    host,
    minimal,
    original,
    additions,
    changes,
    updated: JSON.stringify(manifest, null, 2) + '\n',
  };
}

export async function runAdd(args: string[], root = process.cwd()) {
  const { values, flags } = parseCliArgs(args, {
    command: 'add',
    valueFlags: ['host', 'rn-profile'],
    booleanFlags: ['dry-run', 'yes', 'skip-setup', 'help'],
  });
  if (flags.has('help')) return;
  if (flags.has('dry-run') && flags.has('yes'))
    throw new UsageError('Choose --dry-run or --yes, not both.');
  const preview = plan(root, values.get('host'), values.get('rn-profile'));
  console.log(`Unikit ${preview.host} integration in ${root}:\n  ${preview.changes.join('\n  ')}`);
  if (preview.host === 'react-native')
    console.log(
      preview.minimal
        ? '  Profile: minimal (public synchronous commands, 128-byte frames). For events, channels, async workers or permissions use --rn-profile full.'
        : '  Profile: full (events, channels, async workers and permissions).',
    );
  if (!flags.has('skip-setup')) {
    console.log(
      '  setup: generate src/generated, install dependencies (including install scripts and lockfile changes), build Rust',
    );
    if (preview.host === 'react-native')
      console.log(
        '  setup: modules/unikit-bridge, native scripts and local module dependency in package.json',
      );
    if (preview.host === 'tauri')
      console.log(
        '  setup: src-tauri/src/unikit_setup.rs, enable app.withGlobalTauri in src-tauri/tauri.conf.json',
      );
  }
  if (flags.has('dry-run')) return;
  if (!flags.has('yes')) {
    if (!process.stdin.isTTY)
      throw new UsageError('No changes made. Review the preview and pass --yes to apply.');
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    try {
      if (!/^y(es)?$/i.test((await prompt.question('Apply these changes? [y/N] ')).trim())) return;
    } finally {
      prompt.close();
    }
  }
  const confirmed = plan(root, values.get('host'), values.get('rn-profile'));
  if (confirmed.host !== preview.host || confirmed.original !== preview.original)
    throw new Error('Project changed during preview; run rustra add again.');
  await mkdir(resolve(root, 'unikit'));
  for (const [name, content] of preview.additions) {
    const path = resolve(root, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, { flag: 'wx' });
  }
  await writeFile(resolve(root, 'package.json'), preview.updated);
  if (!flags.has('skip-setup')) await runSetup(['--config', resolve(root, 'unikit.json')]);
  else console.log('Run rustra setup to generate and build.');
  const entry = preview.host === 'react-native' ? './generated' : './generated/index.js';
  console.log(
    `Edit unikit/src/commands.rs. From src/: import { add } from '${entry}'; await add(20, 22);`,
  );
}
