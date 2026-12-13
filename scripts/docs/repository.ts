import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

export const workspaceRoot = resolve(import.meta.dirname, '../..');
export const requirementsPath = 'docs/product/requirements.md';
export const traceabilityPath = 'docs/operations/traceability.md';
export const conflictsPath = 'docs/governance/conflicts.md';
export const openapiPath = 'docs/contracts/openapi.yaml';

export interface Source {
  file: string;
  line: number;
}

export interface Diagnostic {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  file?: string;
  line?: number;
}

export function collectFiles(root: string, dir: string, accept: (file: string) => boolean): string[] {
  let entries;
  try {
    entries = readdirSync(resolve(root, dir), { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return entries
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) return collectFiles(root, path, accept);
      return entry.isFile() && accept(path) ? [path] : [];
    });
}

export type Frontmatter = Record<string, string | string[]>;

export function parseFrontmatter(content: string, report: (message: string, line: number) => void) {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0] !== '---') {
    report("Missing YAML frontmatter opening '---'", 1);
    return { meta: null, lines, start: 0 };
  }
  const end = lines.indexOf('---', 1);
  if (end === -1) {
    report("Missing YAML frontmatter closing '---'", 1);
    return { meta: null, lines, start: 0 };
  }
  const meta: Frontmatter = Object.create(null);
  const keyLines: Record<string, number> = Object.create(null);
  let currentList: string[] | undefined;
  const unquote = (value: string) => value.replace(/^['"](.*)['"]$/, '$1');
  for (let i = 1; i < end; i++) {
    const line = lines[i];
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const item = /^\s+-\s+(.+)$/.exec(line);
    if (item && currentList) {
      currentList.push(unquote(item[1].trim()));
      continue;
    }
    currentList = undefined;
    const property = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (!property) {
      report('Malformed frontmatter line', i + 1);
      continue;
    }
    const [, key, raw] = property;
    if (Object.hasOwn(meta, key)) report(`Duplicate frontmatter field '${key}'`, i + 1);
    keyLines[key] = i + 1;
    const value = raw.trim();
    if (value === '') {
      currentList = [];
      meta[key] = currentList;
    } else {
      meta[key] = value === '[]' ? [] : unquote(value);
    }
  }
  return { meta, lines, start: end + 1, keyLines };
}
