import { readFileSync, writeFileSync } from 'node:fs';
import type { Note } from '../../src/index.ts';
import { compare } from '../pattern/infer.ts';
import { startModel } from '../pattern/model.ts';
import { prepare, validateInput, type Annotation, type Input, type Passage } from '../shared/passage.ts';
import { analyze, type Trace } from './engine/index.ts';

export type Prediction = {
  id: string;
  A: Note[];
  C: Note[];
  R: Note[];
  S: Note[];
  fallback?: { C?: string; S?: string };
};
export type TraceRow = { id: string; R: Trace[]; S: Trace[] };
export async function infer(
  input: Input[],
  traces?: TraceRow[],
  observe?: (p: Passage, c: Annotation[], row: Prediction) => void,
) {
  validateInput(input);
  const predictions: Prediction[] = [];
  const b = startModel('B'),
    c = startModel('C');
  try {
    for (const row of input) {
      const passage = prepare(row);
      const [pos, parsed] = await Promise.all([b.annotate(passage), c.annotate(passage)]);
      const { A, C, fallback } = compare(passage, pos, parsed);
      const R = analyze(passage, undefined, { trace: !!traces });
      const S = analyze(passage, parsed, { trace: !!traces });
      const prediction: Prediction = { id: row.id, A, C, R: R.notes, S: S.notes };
      if (fallback || S.fallback)
        prediction.fallback = { ...(fallback ? { C: fallback } : {}), ...(S.fallback ? { S: S.fallback } : {}) };
      predictions.push(prediction);
      traces?.push({ id: row.id, R: R.traces, S: S.traces });
      observe?.(passage, parsed, prediction);
    }
  } finally {
    b.close();
    c.close();
  }
  return predictions;
}

if (import.meta.main) {
  const traces: TraceRow[] = [];
  const input = JSON.parse(readFileSync(process.argv[2] ?? 0, 'utf8'));
  const predictions = await infer(input, process.argv[3] ? traces : undefined);
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(traces));
  console.log(JSON.stringify(predictions));
}
