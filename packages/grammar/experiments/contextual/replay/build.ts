import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { methodControls } from '../../replay.ts';
import { buildPreview } from '../../../scripts/build-preview.ts';
import { arms, check, read, type Item, type Prediction, type Traces } from '../evaluation/protocol.ts';

export function replay(rows: Item[], predictions: Prediction[], destination: string, traces?: Traces[]) {
  check(rows, predictions, traces);
  const html = readFileSync(fileURLToPath(buildPreview()), 'utf8');
  const marker = 'renderSample(preview ? 1 : 0)';
  if (!html.includes(marker)) throw Error('Missing Passage Card initialization');
  const items = rows.map(({ id, text, pair }, i) => {
    const results = predictions[i];
    const unique = new Set(arms.map((a) => JSON.stringify(results[a])));
    const syntaxDiff = JSON.stringify(results.S) !== JSON.stringify(results.R);
    return { id, text, pair, results, traces: traces?.[i], changed: unique.size > 1, syntaxDiff };
  });
  const asset = (name: string) => readFileSync(resolve(import.meta.dirname, name), 'utf8');
  const payload = JSON.stringify(items).replaceAll('<', '\\u003c');
  const result = html
    .replace('</style>', () => asset('../../pattern/replay/controls.css') + asset('controls.css') + '</style>')
    .replace(marker, () => `${methodControls(arms)}\nconst runs=${payload};\n${asset('controls.js')}`);
  writeFileSync(destination, result);
  console.log(pathToFileURL(destination).href);
}
if (import.meta.main) {
  const [answers, predictions, destination, traces] = process.argv.slice(2);
  replay(
    read(answers),
    read(predictions),
    resolve(destination ?? 'packages/grammar/dist/contextual.html'),
    traces ? read(traces) : undefined,
  );
}
