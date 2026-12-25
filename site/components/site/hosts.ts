import { Monitor, Server, Smartphone, Zap } from 'lucide-react';

export const platforms = {
  node: {
    name: 'Node.js',
    icon: Server,
    transport: 'stdio',
    entry: 'node.js',
    guide: 'getting-started',
  },
  bun: { name: 'Bun', icon: Zap, transport: 'FFI', entry: 'bun.js', guide: 'getting-started' },
  tauri: {
    name: 'Tauri',
    icon: Monitor,
    transport: 'WebView IPC',
    entry: 'tauri.js',
    guide: 'extending/tauri-setup',
  },
  native: {
    name: 'React Native',
    icon: Smartphone,
    transport: 'JSI',
    entry: 'react-native',
    guide: 'extending/react-native-setup',
  },
};
