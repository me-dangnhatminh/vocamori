import assert from 'node:assert/strict';
import * as base from '../../clause/evaluation/protocol.ts';
import type { Span } from '../../../src/index.ts';
import type { Prediction, TraceRow } from '../infer.ts';
import { variants } from '../methods.ts';

export type Item = base.Item & {
  lexical?: {
    target: Span;
    trigger: Span;
    conceptId: string;
    pos: string;
    known: boolean;
    inflected: boolean;
    alternatives: string[];
  }[];
};
export type { Prediction, TraceRow };
export { group, location, reviewKey, read, domains, sampleComplete } from '../../clause/evaluation/protocol.ts';

// A fixed one-to-one mapping lets the frozen validator and blind form see all
// six arrays. Never expose these legacy slot names in reports or traces.
export function slots(predictions: Prediction[]): base.Prediction[] {
  return predictions.map(({ id, A, R, L, D, M, DM }) => ({ id, A, R, L, C: M, S: D, Y: DM }));
}
export function check(rows: Item[], predictions: Prediction[], traces?: TraceRow[]) {
  assert(Array.isArray(predictions));
  base.check(rows, slots(predictions));
  for (const p of predictions) {
    assert.deepEqual(Object.keys(p).sort(), ['id', ...variants].sort(), 'Unexpected prediction keys');
  }
  if (traces !== undefined) {
    assert(Array.isArray(traces) && traces.length === rows.length, 'Incomplete traces');
    for (const [i, row] of rows.entries()) {
      const trace: TraceRow = traces[i];
      assert.equal(trace.id, row.id);
      for (const a of ['L', 'D', 'M', 'DM'] as const) {
        assert(Array.isArray(trace[a]));
        for (const { cue, readings, selected, reason } of trace[a]) {
          const { start, end } = cue.trigger;
          assert(
            Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start && end <= row.text.length,
          );
          assert(typeof reason === 'string' && reason.trim());
          assert(Array.isArray(readings) && (selected === null || readings.some((r) => r.sense === selected)));
        }
      }
    }
  }
}
export function blinded(rows: Item[], predictions: Prediction[]) {
  return base.blinded(rows, slots(predictions));
}
