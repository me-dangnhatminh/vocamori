import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function buildPreview() {
  const root = resolve(import.meta.dirname, '..');
  const template = readFileSync(resolve(root, '../../docs/prototype/passage-card-prototype.html'), 'utf8');
  const marker = '<!-- grammar-preview -->';
  if (!template.includes(marker)) throw new Error('Missing grammar preview mount');
  const bundle = execFileSync(
    process.execPath,
    ['build', resolve(root, 'preview/index.ts'), '--target=browser', '--format=iife'],
    { encoding: 'utf8' },
  );
  const page = template.replace(marker, () => `<script>${bundle.replace(/<\/script/gi, '<\\/script')}</script>`);
  mkdirSync(resolve(root, 'dist'), { recursive: true });
  const file = resolve(root, 'dist/passage-card.html');
  writeFileSync(file, page);
  return pathToFileURL(file).href;
}

if (import.meta.main) console.log(buildPreview());
