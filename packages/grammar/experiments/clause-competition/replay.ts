import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildPreview } from '../../scripts/build-preview.ts';
import { namedControls } from '../replay.ts';
import { methods, variants } from './methods.ts';
import { read, type Item } from '../clause/evaluation/protocol.ts';
import { validate } from '../../scripts/score.ts';
import type { Prediction, TraceRow } from './infer.ts';

export function replay(rows: Item[], predictions: Prediction[], dest: string, traces?: TraceRow[]) {
  validate(rows);
  assert.equal(rows.length, predictions.length);
  if (traces) assert.equal(rows.length, traces.length);
  const items = rows.map(({ id, text, pair }, i) => {
    const results = predictions[i];
    assert.equal(results.id, id);
    if (traces) assert.equal(traces[i].id, id);
    for (const k of variants) validate([{ id, text, expected: results[k] }]);
    return { id, text, pair, results, traces: traces?.[i] };
  });
  const template = readFileSync(new URL(buildPreview()), 'utf8');
  const marker = 'renderSample(preview ? 1 : 0)';
  assert(template.includes(marker));
  const asset = (name: string) => readFileSync(resolve(import.meta.dirname, name), 'utf8');
  const style =
    ['pattern', 'contextual', 'clause'].map((m) => asset('../' + m + '/replay/controls.css')).join('\n') +
    asset('controls.css');
  const payload = JSON.stringify(items).replaceAll('<', '\\u003c');
  const script = namedControls(methods) + '\nconst runs=' + payload + ';\n' + asset('controls.js');
  writeFileSync(
    dest,
    template.replace('</style>', () => style + '</style>').replace(marker, () => script),
  );
  console.log(pathToFileURL(dest).href);
}
if (import.meta.main) {
  const [answers, predictions, dest, traces] = process.argv.slice(2);
  replay(
    read(answers),
    read(predictions),
    resolve(dest ?? 'packages/grammar/dist/competition.html'),
    traces ? read(traces) : undefined,
  );
}
