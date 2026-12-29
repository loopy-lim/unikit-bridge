import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function reportMigrationErrors(run, args, device) {
  const predicate = [
    '(process CONTAINS[c] "migrat" OR process == "addressbooksyncd" OR process == "contactsd"',
    'OR subsystem BEGINSWITH[c] "com.apple.contacts" OR subsystem BEGINSWITH[c] "com.apple.AddressBook")',
    'AND (messageType == error OR messageType == fault)',
  ].join(' ');
  const result = run(
    'xcrun',
    [
      ...args,
      'spawn',
      device,
      'log',
      'show',
      '--last',
      '5m',
      '--style',
      'compact',
      '--predicate',
      predicate,
    ],
    {
      encoding: 'utf8',
      timeout: 10_000,
      killSignal: 'SIGKILL',
      maxBuffer: 2 * 1024 * 1024,
    },
  );
  if (result.error || result.status !== 0) {
    console.warn('smoke: simulator migration log unavailable');
    return;
  }
  const codes = new Map();
  const pattern =
    /Domain=(NS(?:OSStatus|Cocoa|POSIX|Mach|URL|XPC|SQLite)ErrorDomain|CNErrorDomain|kCFErrorDomainCFNetwork) Code=(-?\d{1,12})\b/g;
  for (const [, domain, code] of result.stdout.matchAll(pattern)) {
    const key = `${domain}:${code}`;
    codes.set(key, (codes.get(key) ?? 0) + 1);
  }
  console.warn('smoke: simulator migration error counts', Object.fromEntries(codes));
}

export function bootSimulator(device, env = process.env, run = spawnSync) {
  if (!device) throw new Error('Missing simulator identifier');
  const set = env.UNIKIT_CI_SIM_SET;
  const isolated =
    set &&
    device === env.UNIKIT_CI_SIM_UDID &&
    /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(device);
  const args = set ? ['simctl', '--set', set] : ['simctl'];
  function simctl(command, timeout) {
    const flags = command === 'bootstatus' ? ['-b'] : [];
    const result = run('xcrun', [...args, command, device, ...flags], {
      stdio: 'inherit',
      timeout,
      killSignal: 'SIGKILL',
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(`simctl ${command} ${device} failed: ${result.signal ?? result.status}`);
    }
  }

  try {
    simctl('bootstatus', 300_000);
  } catch (error) {
    if (!isolated || error.code !== 'ETIMEDOUT') throw error;
    console.warn(`::warning::Simulator ${device} boot timed out after 300s; restarting it once`);
    reportMigrationErrors(run, args, device);
    simctl('shutdown', 30_000);
    simctl('bootstatus', 180_000);
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  bootSimulator(process.argv[2]);
}
