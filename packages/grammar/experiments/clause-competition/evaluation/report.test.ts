import { test } from 'node:test';
import assert from 'node:assert/strict';
import { report } from './report.ts';
import { blinded, type Item, type Prediction } from './protocol.ts';
import { eligible, gates } from './gates.ts';
const note = { conceptId: 'manner', pattern: 'the way', spans: [{ start: 0, end: 7 }], explanation: 'Cách thức' };
const rows: Item[] = [{ id: 's1', text: 'The way we read.', cluster: 'book', domain: 'prose', expected: [note] }];
const predictions: Prediction[] = [{ id: 's1', A: [], R: [], L: [note], M: [note], D: [note], DM: [] }];
test('no notes or incomplete human review cannot produce a successful decision', () => {
  const result = report(rows, predictions);
  assert.equal(result.decision, null);
  assert.equal(result.reviewed, false);
  assert.equal(result.pending, 1);
  const t = result.sets.passages;
  assert.equal(t.results.DM.recall, 0);
  assert.equal(t.results.DM.precision, null);
  assert.equal(t.paired['DM-L'].lost, 1);
  assert.equal(t.paired['DM-L'].hidden, 1);
  assert.equal(t.lexical, null);
  assert.throws(() => report(rows, predictions, { first: {}, second: {} }), /Missing verdicts/);
});
test('a repeated wrong explanation is one blinded item and one missed occurrence', () => {
  const p = [{ ...predictions[0], DM: [note, note] }];
  const bank = blinded(rows, p);
  assert.equal(bank.length, 1);
  const first = { [bank[0].key]: { verdict: 'wrong' as const, reason: 'wrong reading' } };
  const result = report(rows, p, { first, second: { ...first } });
  assert.equal(result.decision, null);
  assert.equal(result.before?.passages.results.DM.tp, 1);
  assert.equal(result.sets.passages.results.DM.fp, 2);
  assert.equal(result.sets.passages.results.DM.fn, 1);
});
test('selection requires all twelve groups even when overall scores are high', () => {
  const v = report(rows, predictions);
  const scores = v.sets.passages.results;
  assert.equal(eligible(scores, scores), false);
});
test('out-of-vocabulary comparison is limited to independently annotated targets', () => {
  const lexical = [
    {
      target: { start: 4, end: 7 },
      pos: 'NN',
      known: false,
      inflected: true,
      conceptId: 'manner',
      trigger: { start: 0, end: 3 },
      alternatives: ['route'],
    },
  ];
  const r = report([{ ...rows[0], lexical }], predictions).sets.passages;
  assert.equal(r.lexical?.results.M.tp, 1);
  assert.equal(r.lexical?.results.DM.fn, 1);
  assert.equal(r.lexical?.results.DM.precision, null);
  assert.equal(r.lexical?.paired['DM-M'].delta.recall, -1);
});

test('lexical strata follow the annotated cue, including wrong boundaries and excluding nested concepts', () => {
  const lexical = [
    {
      target: { start: 12, end: 16 },
      trigger: { start: 0, end: 3 },
      conceptId: 'manner',
      pos: 'VB',
      known: false,
      inflected: true,
      alternatives: ['route'],
    },
  ];
  const shorter = { ...note, spans: [{ start: 0, end: 3 }] };
  const nested = { ...note, conceptId: 'purpose', spans: [{ start: 12, end: 16 }] };
  const p = [{ ...predictions[0], DM: [shorter, nested] }];
  const r = report([{ ...rows[0], lexical }], p).sets.passages;
  assert.equal(r.lexical?.results.DM.fp, 1);
  assert.equal(r.unknownByConcept?.manner?.paired['DM-D'].introduced, 1);
  assert.equal(r.lexical?.results.DM.fn, 1);
  assert.equal(r.inflected?.results.M.tp, 1);
  assert.equal(r.known?.results.M.recall, null);
});

test('misinterpreted statements count for continuous as well as simple perfect', () => {
  const n = { ...note, conceptId: 'present-perfect-continuous' };
  const p = [{ ...predictions[0], DM: [n] }];
  const first = Object.fromEntries(
    blinded(rows, p).map(({ key, note }) => [
      key,
      {
        verdict: note.conceptId === n.conceptId ? ('statementAsQuestion' as const) : ('ok' as const),
        reason: 'fixture',
      },
    ]),
  );
  assert.equal(report(rows, p, { first, second: { ...first } }).sets.passages.results.DM.statementAsQuestion, 1);
});

test('a positive paired result cannot offset recall loss, a missed group or a weak control comparison', () => {
  const pair = [0, 1].map((i) => ({
    id: 'case' + i,
    text: 'The way we read.',
    cluster: 'family',
    pair: 'pair',
    target: 'manner',
    relation: 'positive' as const,
    intent: 'fixture',
    expected: [note],
  }));
  const input = [...pair, ...rows];
  const sets = report(
    input,
    input.map((r) => ({ ...predictions[0], id: r.id, DM: [note] })),
  ).sets;
  const { cases, passages } = sets;
  // Exercise the thresholds directly with synthetic aggregates. No proof or independent scores.
  for (const set of [cases, passages]) {
    set.results.DM.reversed = 0;
    set.results.A.recall = 0.99;
    for (const group of Object.values(set.results.DM.byConcept))
      Object.assign(group, { positive: 20, negative: 20, hits: 14, falseAlarms: 0 });
    for (const g of Object.values(set.support)) g.sufficient = true;
    for (const key of ['DM-L', 'DM-R', 'DM-A']) {
      set.paired[key] = { ...set.paired[key], delta: { precision: 0.02, recall: -0.02 } };
      set.paired[key].ci95.precision.low = 0.001;
    }
  }
  cases.pairs!.focus.DM.total = 140;
  cases.pairs!.paired['DM-M'].ci95.low = 0.01;
  assert.equal(gates(sets).selected, 'clause-competition-morphology');
  Object.assign(passages.paired['DM-M'].delta, { recall: -0.0201 });
  assert.equal(gates(sets).selected, null);
  Object.assign(passages.paired['DM-M'].delta, { recall: -0.02 });
  cases.results.DM.byConcept.manner.hits = 13;
  assert.equal(gates(sets).selected, null);
  cases.results.DM.byConcept.manner.hits = 14;
  passages.paired['DM-R'].ci95.precision.low = 0;
  assert.equal(gates(sets).selected, null);
});
