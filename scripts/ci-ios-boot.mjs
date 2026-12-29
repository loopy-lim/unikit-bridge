import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
    simctl('bootstatus', 240_000);
  } catch (error) {
    if (!isolated || error.code !== 'ETIMEDOUT') throw error;
    console.warn(`::warning::Simulator ${device} boot timed out after 240s; restarting it once`);
    simctl('shutdown', 30_000);
    simctl('bootstatus', 240_000);
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  bootSimulator(process.argv[2]);
}
