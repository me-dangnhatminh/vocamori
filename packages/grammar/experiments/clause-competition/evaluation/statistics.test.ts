import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measure, all, contrasts, pairs } from './statistics.ts';
import { blinded, check, reviewKey, type Item, type Prediction } from './protocol.ts';
import { reconcile } from './review.ts';

const note = { conceptId: 'manner', spans: [{ start: 0, end: 7 }], pattern: 'the way', explanation: 'Phương thức' };
const rows: Item[] = Array.from({ length: 4 }, (_, i) => ({
  id: String(i),
  target: 'manner',
  pair: 'p' + Math.floor(i / 2),
  relation: 'flip',
  intent: 'fixture',
  cluster: 'family',
  text: i % 2 ? 'The way is long.' : 'The way they did it.',
  expected: i % 2 ? [] : [note],
}));
const predictions: Prediction[] = rows.map(({ id }, i) => ({
  id,
  A: [],
  R: [],
  L: [note],
  D: i % 2 ? [] : [note],
  M: [],
  DM: i % 2 ? [] : [note],
}));
test('family resampling, all-or-nothing pair matching and nonselection for empty denominators', () => {
  check(rows, predictions);
  const evaluated = measure(rows, predictions);
  const data = all((a) => evaluated[a].details);
  const summary = pairs(rows, data);
  assert.equal(summary.focus.L.passed, 0);
  assert.equal(summary.focus.DM.passed, 2);
  assert.equal(summary.outcomes[0].changes['DM-M'].gained, 1);
  assert.equal(summary.paired['DM-M'].ci95.low, 1);
  assert.equal(summary.paired['DM-M'].ci95.valid, 10000);
  const intervals = contrasts(rows, data, false);
  assert.equal(intervals['DM-L'].ci95.clusters, 1);
  assert.equal(intervals['DM-L'].ci95.precision.low, 0.5);
  assert.equal(intervals['DM-L'].removed, 2);
  assert.equal(intervals['DM-L'].hidden, 2);
  assert.equal(intervals['DM-M'].ci95.precision.valid, 0);
  assert.equal(intervals['DM-M'].delta.precision, null);
  assert.equal(intervals['DM-L'].meaning, null);
});
test('review of the six methods deduplicates and preserves method identity even with identical locations', () => {
  const wrong = { ...note, explanation: 'Sai nghĩa' };
  const input = predictions.map((p, i) => ({ ...p, M: i % 2 ? [] : [wrong] }));
  const bank = blinded(rows, input);
  assert.equal(bank.length, 3);
  const first = Object.fromEntries(
    bank.map(({ key, note: n }) => [
      key,
      { verdict: n.explanation === wrong.explanation ? ('reversed' as const) : ('ok' as const), reason: 'fixture' },
    ]),
  );
  assert.equal(first[reviewKey(rows[0].text, wrong)].verdict, 'reversed');
  const final = reconcile(bank, { first, second: { ...first } });
  const runs = measure(rows, input, final);
  assert.equal(runs.M.result.reversed, 2);
  assert.equal(runs.DM.result.reversed, 0);
  assert.equal(runs.M.result.fp, 2);
  assert.equal(runs.M.result.fn, 2);
  const d = contrasts(
    rows,
    all((a) => runs[a].details),
    true,
  )['DM-M'];
  assert.equal(d.meaning?.fixed, 2);
  assert.equal(d.ci95.meaning?.low, 1);
});
