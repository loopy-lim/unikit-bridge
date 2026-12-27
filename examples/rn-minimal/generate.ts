import { execFileSync } from 'node:child_process';
import {
  minimalTemplate,
  minimalNativeFiles,
} from '../../packages/rustra/src/cli/react-native-minimal';
import { parsePackageSchema } from '../../packages/rustra/src/cli/schema-validation';
import {
  generateCommandsTs,
  generateContractTs,
  generateFrameCodecsTs,
  generateFrameRegistryTs,
  generateTypesTs,
} from '../../packages/rustra/src/cli/generate';
import { generateReactNativeEntryTs } from '../../packages/rustra/src/cli/init-template';
import {
  renderModuleIndex,
  renderReactNativeConfig,
} from '../../packages/rustra/src/cli/react-native-template-common';
import {
  renderAndroidPackage,
  renderGradle,
} from '../../packages/rustra/src/cli/react-native-template-android';

for (const name of ['build.rs', 'src/schema.rs', 'src/bridge.rs']) {
  await Bun.write(`rust/${name}`, minimalTemplate(name));
}
for (const [name, body] of Object.entries(
  minimalNativeFiles('../../rust/Cargo.toml', 'unikit_rn_minimal'),
)) {
  await Bun.write(`modules/bridge/${name}`, body);
}
const json = execFileSync('cargo', ['run', '--locked', '--quiet', '--bin', 'schema'], {
  cwd: 'rust',
  encoding: 'utf8',
});
const schema = parsePackageSchema(JSON.parse(json));
const files = {
  'generated/schema.json': json,
  'generated/types.ts': generateTypesTs(schema),
  'generated/commands.ts': generateCommandsTs(schema),
  'generated/contract.ts': generateContractTs(json),
  'generated/frame-codecs.ts': generateFrameCodecsTs(schema),
  'generated/frame-registry.ts': generateFrameRegistryTs(schema),
  'generated/react-native.ts': generateReactNativeEntryTs(),
  'modules/bridge/src/index.ts': renderModuleIndex(),
  'modules/bridge/react-native.config.js': renderReactNativeConfig(),
  'modules/bridge/android/src/main/java/dev/unikit/bridge/UnikitBridgePackage.kt':
    renderAndroidPackage(),
  'modules/bridge/android/build.gradle':
    renderGradle({
      adapterFromAndroid: '../../../node_modules/@unikit-bridge/rustra/native',
      generatedFromAndroid: '../../../generated',
      manifestFromModule: '../../rust/Cargo.toml',
      rustLibrary: 'unikit_rn_minimal',
    }) + 'tasks.named("buildRustAndroid") { inputs.file("../build.sh") }\n',
};
for (const [path, body] of Object.entries(files)) await Bun.write(path, body);
