import { readFileSync, writeFileSync } from 'node:fs';
import type { Note } from '../../src/index.ts';
import {
  infer as contextual,
  type Prediction as Controls,
  type TraceRow as ControlTrace,
} from '../contextual/infer.ts';
import type { Annotation, Input, Passage } from '../shared/passage.ts';
import { analyze, type Trace } from './engine/index.ts';

export type Prediction = Controls & {
  L: Note[];
  Y: Note[];
  fallback?: { C?: string; S?: string; Y?: string };
};
export type TraceRow = ControlTrace & { L: Trace[]; Y: Trace[] };

// Use the frozen runner's callback so S and Y see exactly the same annotations.
// Neither detector can read the answer file, source category or target.
export async function infer(
  input: Input[],
  traces?: TraceRow[],
  observe?: (passage: Passage, parsed: Annotation[], row: Prediction) => void,
) {
  const predictions: Prediction[] = [];
  const controls = traces ? ([] as ControlTrace[]) : undefined;
  await contextual(input, controls, (passage, parsed, row) => {
    const L = analyze(passage, undefined, { trace: !!traces });
    const Y = analyze(passage, parsed, { trace: !!traces });
    const prediction: Prediction = { ...row, L: L.notes, Y: Y.notes };
    if (Y.fallback) prediction.fallback = { ...row.fallback, Y: Y.fallback };
    if (controls && traces) traces.push({ ...controls[predictions.length], L: L.traces, Y: Y.traces });
    predictions.push(prediction);
    observe?.(passage, parsed, prediction);
  });
  return predictions;
}

if (import.meta.main) {
  const input: unknown = JSON.parse(readFileSync(process.argv[2] ?? 0, 'utf8'));
  const traces: TraceRow[] = [];
  if (!Array.isArray(input)) throw Error('Expected an array of inputs');
  const predictions = await infer(input, process.argv[3] ? traces : undefined);
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(traces));
  console.log(JSON.stringify(predictions));
}
