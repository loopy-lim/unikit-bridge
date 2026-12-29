const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');
const config = getDefaultConfig(__dirname);
const generated = path.join(__dirname, 'generated') + path.sep;
config.resolver.resolveRequest = (context, name, platform) => {
  if (context.originModulePath.startsWith(generated) && name.startsWith('./')) {
    name = name.replace(/\.js$/, '.ts');
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;
