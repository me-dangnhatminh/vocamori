import assert from 'node:assert/strict';
import { analyze } from '../contextual/evaluation/diagnostics.ts';
import { check } from '../contextual/evaluation/protocol.ts';
import { draws, seed } from '../shared/bootstrap.ts';
import { group } from '../shared/evaluation.ts';
import type { Item } from '../clause-competition/evaluation/protocol.ts';
import { families } from '../clause-competition/engine/candidates.ts';
import { focus } from '../clause-competition/methods.ts';
import { configs, configurations, suffixes, type Key, type Prediction } from './config.ts';
import { compare, type Run, type Pair } from './statistics.ts';

function validate(rows: Item[], predictions: Prediction[]) {
  const expected = configs.map((c) => c.key).sort();
  for (const p of predictions) assert.deepEqual(Object.keys(p.notes).sort(), expected, 'Incomplete configuration set');
  // Reuse the frozen four-slot validator only for input, span and pair checks.
  for (const tail of suffixes)
    check(
      rows,
      predictions.map(({ id, notes }) => ({
        id,
        A: notes[`A${tail}`],
        C: notes[`R${tail}`],
        R: notes[`M${tail}`],
        S: notes[`DM${tail}`],
      })),
    );
}

function pairScore(key: Key, pairs: Pair[]) {
  if (!pairs.length) return null;
  const count = pairs.filter((pair) => pair.passed[key]).length;
  return { passed: count, total: pairs.length, rate: count / pairs.length };
}

// Aggregate occurrences in the eight concepts open to M/DM. The full-set
// denominators and all twelve concept results remain visible alongside it.
function scoped(run: Run) {
  let tp = 0,
    fp = 0,
    fn = 0;
  for (const concept of families.keys()) {
    const g = run.summary.byConcept[concept];
    tp += g.tp;
    fp += g.fp;
    fn += g.fn;
  }
  return { tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null };
}

export function evaluate(rows: Item[], predictions: Prediction[]) {
  validate(rows, predictions);
  const runs = configurations((key) =>
    analyze(
      rows,
      predictions.map((p) => ({ id: p.id, A: p.notes[key], C: [], R: [], S: [] })),
      'A',
    ),
  );
  const paired = rows.map((row, i) => ({ row, i })).filter(({ row }) => row.pair);
  const pairs = [...group(paired, (x) => x.row.pair!).values()].map((items) => ({
    first: items[0].i,
    focus: focus.some((id) => id === items[0].row.target),
    passed: configurations((key) =>
      items.every(({ i }) => {
        const { fp, fn } = runs[key].details[i];
        return !fp && !fn;
      }),
    ),
  }));
  const focused = pairs.filter((pair) => pair.focus);
  return {
    decision: null,
    rows: rows.length,
    seed,
    draws,
    metrics: configurations((key) => ({
      ...runs[key].summary,
      scoped: scoped(runs[key]),
      pairs: { all: pairScore(key, pairs), focus: pairScore(key, focused) },
    })),
    ...compare(rows, runs, pairs),
  };
}
