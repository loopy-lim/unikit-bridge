import { randomUUID } from 'node:crypto';
import { constants, copyFileSync, rmSync } from 'node:fs';
import { extname } from 'node:path';
import { createBunFfiEngine } from './bun-ffi.js';
import type { BunFfiEngineOptions, BunFfiRuntime } from './bun-ffi-library.js';

export async function loadDevImage(
  artifact: string,
  options: BunFfiEngineOptions,
): Promise<BunFfiRuntime> {
  const library = `${artifact}.${randomUUID()}${extname(artifact)}`;
  copyFileSync(artifact, library, constants.COPYFILE_EXCL);
  const remove = () => {
    try {
      rmSync(library, { force: true });
    } catch (error) {
      console.warn(`[unikit] Cannot remove development image ${library}`, error);
    }
  };
  try {
    const runtime = await createBunFfiEngine({ ...options, library });
    process.once('exit', remove);
    return {
      ...runtime,
      close() {
        process.off('exit', remove);
        runtime.close();
        remove();
      },
    };
  } catch (error) {
    remove();
    throw error;
  }
}
