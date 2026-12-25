import type { DiagramIcon } from './diagram-icons';

export function icon(name: DiagramIcon) {
  return `<svg aria-hidden="true" class="doc-icon icon-${name}" viewBox="0 0 24 24"><use href="#diagram-${name}"/></svg>`;
}

type Escape = (text: string) => string;

function fileIcon(path: string): DiagramIcon {
  if (path.endsWith('/')) return 'folder';
  if (path.endsWith('.json')) return 'json';
  if (path.endsWith('.toml')) return 'config';
  if (path.endsWith('.rs')) return 'rust';
  if (/\.tsx?$/.test(path)) return 'source';
  return 'file';
}

function tree(lines: string[], escape: Escape) {
  const files = lines[0].endsWith('/');
  const rows: { depth: number; title: string; notes: string[] }[] = [];
  for (const line of lines.slice(1)) {
    if (!line.replace(/[│\s]/g, '')) continue;
    const match = line.match(/^([ │]*)(?:├|└)─+\s+(.+)$/);
    if (!match) {
      if (!rows.length || !/^\s+\S/.test(line)) return;
      rows[rows.length - 1].notes.push(line.trim());
      continue;
    }
    const depth = match[1].length / 4;
    if (!Number.isInteger(depth) || depth > 5) return;
    const [title, ...notes] = match[2].split(files ? /\s{2,}(?:#|←|→)\s+/ : /\s+→\s+/);
    rows.push({ depth, title, notes });
  }
  if (!rows.length) return;
  const items = rows.map(({ depth, title, notes }) => {
    const kind = files ? fileIcon(title) : depth ? 'arrow' : 'branch';
    const details = notes.map((note) => `<small>${escape(note)}</small>`).join('');
    return `<li style="--depth:${depth}">${icon(kind)}<div><b>${escape(title)}</b>${details}</div></li>`;
  });
  return `<figure class="doc-tree"><figcaption>${icon(files ? 'root' : 'branch')}${escape(lines[0])}</figcaption><ul>${items.join('')}</ul></figure>`;
}

function sequence(steps: string[], icons: DiagramIcon[], escape: Escape) {
  if (steps.length !== icons.length) return;
  const items = steps.map((step, index) => {
    const [title, ...notes] = step.trim().split('\n');
    const details = notes
      .map((note) => `<small>${escape(note.trim().replace(/^- /, ''))}</small>`)
      .join('');
    return `<li>${icon(icons[index])}<div><b>${escape(title)}</b>${details}</div></li>`;
  });
  return `<ol class="doc-sequence">${items.join('')}</ol>`;
}

function timings(lines: string[], escape: Escape) {
  const rows: string[] = [];
  for (const line of lines) {
    if (!line.replace(/[─\s]/g, '')) continue;
    const match = line.match(/^(.+?)\s+(?:[░▒▓█]+\s+)?([\d.]+ (?:µs|ns))(?:\s+\(([\d.]+)%\))?$/);
    if (!match) return;
    const [, label, value, percent] = match;
    if (percent && !(Number(percent) >= 0 && Number(percent) <= 100)) return;
    const bar = percent
      ? `<meter aria-hidden="true" min="0" max="100" value="${percent}"></meter>`
      : '';
    rows.push(
      `<div><span>${escape(label)}</span>${bar}<b>${value}${percent ? ` (${percent}%)` : ''}</b></div>`,
    );
  }
  return `<figure class="timings">${rows.join('')}</figure>`;
}

export function diagram(source: string, escape: Escape) {
  const text = source.trim();
  const lines = text.split('\n');
  if (/^[├└]─+ /m.test(text) && (lines[0].endsWith('/') || text.includes('subprocess stdio'))) {
    return tree(lines, escape);
  }
  if (text.includes('invokeGenerated*') && text.startsWith('┌')) {
    if (
      !lines.at(-1)?.startsWith('└') ||
      lines.slice(1, -1).some((line) => !/^\s*│.*│\s*$/.test(line))
    )
      return;
    const content = lines
      .slice(1, -1)
      .map((line) => line.trim().slice(1, -1).trim())
      .join('\n');
    return sequence(content.split('\n│\n▼\n'), ['ts', 'invoke', 'adapter', 'transport'], escape);
  }
  if (text.includes('rustra codegen') && text.includes('await addNumbers')) {
    return sequence(
      text.split(/\n\s*\|\s*\n\s*v\s*\n/),
      ['rust', 'command', 'package', 'json', 'generate', 'folder', 'ts', 'invoke'],
      escape,
    );
  }
  if (text.startsWith('generated/schema.json') && text.includes('▼')) {
    return sequence(text.split(/\n\s*[│▼]\s*/), ['json', 'command', 'folder'], escape);
  }
  if (/[░▒▓█]/.test(text)) return timings(lines, escape);
}
