import { spawnSync } from 'node:child_process';

export function run(root: string, command: string, args: string[], timeout = 20_000) {
  return spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    timeout,
    maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: '1' },
  });
}

function git(root: string, args: string[]) {
  const result = run(root, 'git', args);
  if (result.status !== 0) throw new Error(result.stderr.trim() || result.error?.message || 'Git command failed');
  return result.stdout;
}

export interface Change {
  status: string;
  file: string;
  previousFile?: string;
}

export function parseNameStatus(value: string): Change[] {
  const fields = value.split('\0');
  const changes: Change[] = [];
  for (let i = 0; i < fields.length && fields[i];) {
    const status = fields[i++];
    const first = fields[i++];
    changes.push(/^[RC]/.test(status) ? { status, file: fields[i++], previousFile: first } : { status, file: first });
  }
  return changes;
}

export function changedFiles(root: string, options: { staged?: boolean; base?: string }) {
  const scope = options.base ? 'compare' : options.staged ? 'staged' : 'all';
  const baseRef = options.base
    ? git(root, ['rev-parse', '--verify', '--end-of-options', `${options.base}^{commit}`]).trim()
    : undefined;
  const comparison = options.staged ? ['--cached'] : [baseRef ?? 'HEAD'];
  const files = parseNameStatus(git(root, ['diff', '--name-status', '-z', '--find-renames', ...comparison, '--']));
  if (!options.staged) {
    for (const file of git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--']).split('\0')) {
      if (file) files.push({ status: '?', file });
    }
  }
  files.sort((a, b) => a.file.localeCompare(b.file));
  return { scope, baseRef, files };
}

export function symbolReferences(root: string, symbol: string, file?: string, limit = 30) {
  const result = run(root, 'git', [
    'grep',
    '--untracked',
    '--no-color',
    '-n',
    '-z',
    '-w',
    '-F',
    '-e',
    symbol,
    '--',
    ...(file
      ? [`:(literal)${file}`]
      : [':(glob)apps/**/*.ts', ':(glob)apps/**/*.tsx', ':(glob)packages/**/*.ts', ':(glob)packages/**/*.tsx']),
  ]);
  if (result.status === 1) return [];
  if (result.status !== 0) throw new Error(result.stderr.trim() || result.error?.message || 'Git source search failed');
  return result.stdout
    .split('\n')
    .filter(Boolean)
    .slice(0, limit)
    .map((row) => {
      const [path, line] = row.split('\0', 3);
      return { file: path, line: Number(line) };
    });
}
