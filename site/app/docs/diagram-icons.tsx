import {
  ArrowDown,
  ArrowRight,
  Braces,
  Cable,
  ChevronDown,
  CodeXml,
  FileCode,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  Layers,
  Package,
  Play,
  Settings,
  Terminal,
  Workflow,
} from 'lucide-react';
import { platforms } from '@/components/site/hosts';

const symbols = {
  arrow: ArrowRight,
  down: ArrowDown,
  disclosure: ChevronDown,
  folder: Folder,
  root: FolderOpen,
  source: FileCode,
  json: FileJson,
  file: FileText,
  rust: Braces,
  ts: CodeXml,
  package: Package,
  command: Terminal,
  generate: Workflow,
  invoke: Play,
  adapter: Layers,
  transport: Cable,
  config: Settings,
  branch: GitBranch,
  node: platforms.node.icon,
  bun: platforms.bun.icon,
  tauri: platforms.tauri.icon,
  native: platforms.native.icon,
};

export type DiagramIcon = keyof typeof symbols;

export function icon(name: DiagramIcon) {
  return `<svg aria-hidden="true" class="doc-icon icon-${name}" viewBox="0 0 24 24"><use href="#diagram-${name}"/></svg>`;
}

export function DiagramSymbols() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute">
      <defs>
        {Object.entries(symbols).map(([name, Icon]) => (
          <g key={name} id={`diagram-${name}`}>
            <Icon size={24} />
          </g>
        ))}
      </defs>
    </svg>
  );
}
