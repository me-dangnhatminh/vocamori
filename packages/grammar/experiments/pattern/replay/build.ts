import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { methodControls } from '../../replay.ts';
import { buildPreview } from '../../../scripts/build-preview.ts';
import { arms, check, read, type Item } from '../evaluation/report.ts';
import type { Prediction } from '../infer.ts';

export function replay(rows: Item[], predictions: Prediction[], destination: string) {
  check(rows, predictions);
  const html = readFileSync(fileURLToPath(buildPreview()), 'utf8');
  const marker = 'renderSample(preview ? 1 : 0)';
  if (!html.includes(marker)) throw Error('Missing Passage Card initialization');
  const items = rows.map(({ id, text }, i) => {
    const p = predictions[i];
    const unique = new Set(arms.map((a) => JSON.stringify(p[a])));
    return { id, text, results: p, changed: unique.size > 1 };
  });
  const script = readFileSync(resolve(import.meta.dirname, 'controls.js'), 'utf8');
  const css = readFileSync(resolve(import.meta.dirname, 'controls.css'), 'utf8');
  const payload = JSON.stringify(items).replaceAll('<', '\\u003c');
  const result = html
    .replace('</style>', () => css + '</style>')
    .replace(marker, () => `${methodControls(arms)}\nconst runs=${payload};\n${script}`);
  writeFileSync(destination, result);
  console.log(pathToFileURL(destination).href);
}
if (import.meta.main) {
  const [answers, predictions, destination] = process.argv.slice(2);
  replay(read(answers), read(predictions), resolve(destination ?? 'packages/grammar/dist/pattern.html'));
}
