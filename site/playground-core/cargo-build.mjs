export const cargoBuild = ['cargo', 'build', '--locked', '--manifest-path', 'playground-core/Cargo.toml', '--target', 'wasm32-unknown-unknown', '--release'];

/** @param {'add' | 'multiply'} operator @param {number} offset */
export function formulaEnv(operator, offset) {
  return {
    RUSTRA_PLAYGROUND_OPERATOR: operator,
    RUSTRA_PLAYGROUND_OFFSET: String(offset),
  };
}
