import { readFileSync, writeFileSync } from 'node:fs';
import { analyzeGrammar, type Note } from '../../src/index.ts';
import { validateInput } from '../pattern/infer.ts';
import { prepare, type Input } from '../pattern/model.ts';
import { analyze as contextual } from '../contextual/engine/index.ts';
import { analyze } from './engine/index.ts';
import type { Arm, Choice } from './engine/types.ts';
import type { Method } from './methods.ts';
export type Prediction = { id: string } & Record<Method, Note[]>;
export type TraceRow = { id: string } & Record<Arm, Choice[]>;

export function infer(input: Input[], traces?: TraceRow[]): Prediction[] {
  validateInput(input);
  return input.map(({ id, text }) => {
    const p = prepare({ id, text });
    const L = analyze(p, 'L'),
      D = analyze(p, 'D'),
      M = analyze(p, 'M'),
      DM = analyze(p, 'DM');
    traces?.push({ id, L: L.choices, D: D.choices, M: M.choices, DM: DM.choices });
    return { id, A: analyzeGrammar(p.text), R: contextual(p).notes, L: L.notes, D: D.notes, M: M.notes, DM: DM.notes };
  });
}

if (import.meta.main) {
  const rows: unknown = JSON.parse(readFileSync(process.argv[2] ?? 0, 'utf8'));
  validateInput(rows);
  const traces: TraceRow[] = [];
  const predictions = infer(rows, process.argv[3] ? traces : undefined);
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(traces));
  console.log(JSON.stringify(predictions));
}
