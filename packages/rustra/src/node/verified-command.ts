import { accessSync, constants } from 'node:fs';
import { delimiter, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { revisionOf } from '../dev-session.js';
import { UnikitCommandError } from '../types/index.js';
import type { NodeProcessTransportOptions } from './node-core.js';

export function verifiedCommand({ command, spawnOptions }: NodeProcessTransportOptions) {
  const base = spawnOptions?.cwd ?? process.cwd();
  const cwd = typeof base === 'string' ? resolve(base) : fileURLToPath(base);
  const windows = process.platform === 'win32';
  const direct =
    isAbsolute(command) || command.includes('/') || (windows && command.includes('\\'));
  const path =
    spawnOptions?.env?.PATH ?? (spawnOptions?.env && !windows ? '/usr/bin:/bin' : process.env.PATH);
  const dirs = direct ? [''] : (path ?? '').split(delimiter);
  const names =
    windows && !/\.(?:exe|com)$/i.test(command) ? [`${command}.com`, `${command}.exe`] : [command];
  for (const dir of dirs) {
    for (const name of names) {
      const executable = resolve(cwd, dir, name);
      try {
        accessSync(executable, constants.X_OK);
      } catch {
        continue;
      }
      const revision = revisionOf(executable);
      return () => {
        if (revision !== revisionOf(executable))
          throw new UnikitCommandError(
            'contract.mismatch',
            'Node binary changed after verification. Reload the runtime before invoking.',
          );
        return executable;
      };
    }
  }
  throw new UnikitCommandError(
    'contract.unenforceable',
    `Cannot resolve Node runtime executable: ${command}`,
  );
}
