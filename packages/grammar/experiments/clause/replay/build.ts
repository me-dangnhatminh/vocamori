import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildPreview } from '../../../scripts/build-preview.ts';
import { prepare } from '../../pattern/model.ts';
import { arms, check, read, type Item, type Prediction, type Traces } from '../evaluation/protocol.ts';
import { methodControls } from '../methods.ts';

export function replay(rows: Item[], predictions: Prediction[], destination: string, traces?: Traces[]) {
  check(rows, predictions, traces);
  const html = readFileSync(new URL(buildPreview()), 'utf8');
  const marker = 'renderSample(preview ? 1 : 0)';
  if (!html.includes(marker)) throw Error('Missing Passage Card initialization');
  const items = rows.map(({ id, text, pair }, i) => {
    // Role indices are sentence-local. Preserve case, apostrophes and repeated words.
    const words =
      traces && prepare({ id, text }).tokens.map((tokens) => tokens.map(({ start, end }) => text.slice(start, end)));
    return { id, text, pair, results: predictions[i], traces: traces?.[i], words };
  });
  const asset = (name: string) => readFileSync(resolve(import.meta.dirname, name), 'utf8');
  const style = ['../../pattern/replay/controls.css', '../../contextual/replay/controls.css', 'controls.css']
    .map(asset)
    .join('\n');
  const payload = JSON.stringify(items).replaceAll('<', '\\u003c');
  const result = html
    .replace('</style>', () => style + '</style>')
    .replace(marker, () => `${methodControls(arms)}\nconst runs=${payload};\n${asset('controls.js')}`);
  writeFileSync(destination, result);
  console.log(pathToFileURL(destination).href);
}

if (import.meta.main) {
  const [answers, predictions, destination, traces] = process.argv.slice(2);
  replay(
    read(answers),
    read(predictions),
    resolve(destination ?? 'packages/grammar/dist/clause.html'),
    traces ? read(traces) : undefined,
  );
}
