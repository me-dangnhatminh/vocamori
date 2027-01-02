import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Item } from '../clause-competition/evaluation/protocol.ts';
import { configurations, type Prediction } from './config.ts';
import { evaluate } from './report.ts';
import { inspectChanges } from './ablation.ts';
import { createRunner } from './infer.ts';
import { project } from './lookup.ts';
import { prepare } from '../shared/passage.ts';

const note = { conceptId: 'manner', pattern: 'the way', explanation: 'Cách thức', spans: [{ start: 0, end: 7 }] };
const cases: Item[] = [true, false].map((positive, i) => ({
  id: String(i),
  text: positive ? 'The way they did it.' : 'The way is blocked.',
  target: 'manner',
  pair: 'one',
  cluster: 'family',
  relation: 'flip',
  intent: 'fixture',
  expected: positive ? [note] : [],
}));
const predictions: Prediction[] = cases.map(({ id }, i) => ({
  id,
  notes: configurations((key) => {
    if (key === 'DM+') return i ? [] : [note];
    if (key === 'R+') return [note];
    if (key === 'M+') return i ? [] : [note, note];
    return [];
  }),
}));

test('dictionary scoring preserves clusters, both sides of a pair, repeated errors and undefined rates', () => {
  const result = evaluate(cases, predictions);
  assert.equal(result.decision, null);
  assert.equal(Object.keys(result.metrics).length, 12);
  assert.equal(result.metrics['DM+'].pairs.focus?.passed, 1);
  assert.equal(result.metrics['M+'].pairs.all?.passed, 0);
  assert.equal(result.metrics['M+'].diagnostics.duplicate, 1);
  const c = result.comparisons['DM+ vs M+'];
  assert.equal(c.removed, 1);
  assert.equal(c.ci95.clusters, 1);
  assert.equal(c.ci95.precision.low, 0.5);
  assert.equal(c.ci95.pairs.low, 1);
  assert.equal(result.comparisons['DM+ vs DM'].gained, 1);
  assert.equal(result.comparisons['DM+ vs DM'].ci95.precision.valid, 0);
  assert.equal(result.comparisons['R+ vs R'].introduced, 1);
  assert.equal(result.interaction.delta.precision, null);
  assert.equal(result.interaction.delta.recall, 0);
});

test('dictionary report rejects missing, mixed or reordered configurations and incomplete pairs', () => {
  assert.throws(() => evaluate(cases, predictions.slice(1)));
  assert.throws(() => evaluate(cases, [...predictions].reverse()));
  assert.throws(() => evaluate(cases.slice(0, 1), predictions.slice(0, 1)));
  const partial = structuredClone(predictions);
  Reflect.deleteProperty(partial[1].notes, 'M+');
  assert.throws(() => evaluate(cases, partial));
  assert.throws(() =>
    evaluate(
      cases,
      predictions.map((p) => ({ ...p, notes: { ...p.notes, unknown: [] } })),
    ),
  );
});

test('source samples are not sentence pairs, zero positives and zero predictions have no rate', () => {
  const result = evaluate(
    [{ id: '0', text: 'No notes.', domain: 'prose', cluster: 'book', expected: [] }],
    [{ id: '0', notes: configurations(() => []) }],
  );
  assert.equal(result.metrics.A.pairs.all, null);
  assert.equal(result.metrics.A.recall, null);
  assert.equal(result.comparisons['M+ vs M'].ci95.recall.valid, 0);
  assert.equal(result.comparisons['M+ vs M'].ci95.pairs.low, null);
});

test('exploratory leave-one-group-out checks are local to one word and never edit scored data', () => {
  const dictionary = project([
    ['quibble', ['v', 'n']],
    ['leaden', ['adj']],
  ]);
  const p = prepare({ id: 'probe', text: 'They used to quibble.' });
  const augmented = createRunner(dictionary, 'A', 'full')(p).notes;
  const row = { id: p.id, notes: configurations((key) => (key === 'A+' ? augmented : [])) };
  const original = structuredClone(row);
  const result = inspectChanges(dictionary, [p], [row]);
  assert.deepEqual(
    result.map((r) => [r.id, r.method, r.sensitive.map((s) => [s.word, s.group])]),
    [['probe', 'A', [['quibble', 'v']]]],
  );
  assert.deepEqual(row, original);
  assert.deepEqual(dictionary.entries.get('quibble'), ['v', 'n']);
});

test('all methods have a direct control, six augmented contrasts, and a separate verb-only check', () => {
  const report = evaluate(cases, predictions);
  assert.equal(Object.keys(report.comparisons).length, 25);
  for (const code of ['A', 'R', 'M', 'DM']) {
    for (const key of [code + '+ vs ' + code, code + ':VB vs ' + code, code + '+ vs ' + code + ':VB'])
      assert.ok(report.comparisons[key], key);
  }
  assert.equal(report.metrics['M+'].scoped.fp, 1);
  const controlled = predictions.map((p, i) => ({
    id: p.id,
    notes: configurations((key) => (key === 'DM+' && !i ? [note] : [])),
  }));
  const result = evaluate(cases, controlled);
  assert.equal(result.interaction.delta.recall, 1);
  assert.deepEqual(result.interaction.ci95.recall, { valid: 10000, low: 1, high: 1 });
  assert.equal(result.comparisons['DM+ vs DM'].ci95.focus.low, 1);
});
