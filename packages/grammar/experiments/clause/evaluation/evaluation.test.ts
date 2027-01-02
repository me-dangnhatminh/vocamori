import assert from 'node:assert/strict';
import { test } from 'node:test';
import { concepts } from '../../../src/index.ts';
import { gates } from './gates.ts';
import { report } from './report.ts';
import {
  blinded,
  check,
  domains,
  reviewKey,
  sampleComplete,
  type Item,
  type Prediction,
  type Trace,
  type Traces,
} from './protocol.ts';
import { audit, form, reconcile, type Decisions } from './review.ts';

const conceptId = 'present-perfect';
const spans = [
  { start: 5, end: 9 },
  { start: 10, end: 14 },
];
const note = { conceptId, spans, pattern: 'have + V3', explanation: 'Họ đã đi.' };
const question = { ...note, explanation: 'Họ đi chưa?' };
const row: Item = {
  id: 'one',
  text: 'They have left.',
  domain: 'prose',
  cluster: 'source',
  expected: [{ conceptId, spans, required: 'Câu kể' }],
};
const p: Prediction = {
  id: row.id,
  A: [],
  C: [],
  R: [question],
  S: [note],
  L: [note],
  Y: [question, note],
  fallback: { Y: 'timeout,alignment' },
};
const first: Decisions = {
  [reviewKey(row.text, question)]: { verdict: 'statementAsQuestion', reason: 'Lời kể thành câu hỏi' },
  [reviewKey(row.text, note)]: { verdict: 'ok', reason: 'Câu kể' },
};

test('all six arms validated, blind review deduplicated and empty/omitted outputs audited separately', () => {
  assert.throws(() => check([row], [{ ...p, Y: [{ ...note, spans: [{ start: 1, end: 99 }] }] }]));
  assert.throws(() => check([row], [{ ...p, fallback: { Y: ' ' } }]));
  const bank = blinded([row], [p]);
  assert.equal(bank.length, 2);
  assert.equal(audit([row], [p])[0].missing.length, 1);
  const page = form(bank);
  assert(page.includes('statementAsQuestion') && !page.includes('timeout') && !page.includes('clause-syntax'));
  assert.throws(() => reconcile(bank, { first, second: {} }), /Missing/);
  const key = reviewKey(row.text, question);
  const second: Decisions = { ...first, [key]: { verdict: 'reversed', reason: 'Sai nghĩa' } };
  assert.throws(() => reconcile(bank, { first, second }), /Missing/);
  const result = reconcile(bank, { first, second, tieBreak: { [key]: second[key] } });
  assert.deepEqual(result.initialAgreement, { agreed: 1, total: 2, rate: 0.5 });
  assert.equal(result.decisions[key].verdict, 'reversed');
});

test('wrong sense is FP and FN, duplicate cannot claim a second TP, and syntax failures stay in the sample', () => {
  const result = report([row], [p], { first, second: first });
  const { results, paired, focus } = result.sets.passages;
  assert.equal(result.decision, null);
  assert.equal(result.before!.passages.results.R.tp, 1);
  assert.deepEqual([results.R.tp, results.R.fp, results.R.fn, results.R.statementAsQuestion], [0, 1, 1, 1]);
  assert.deepEqual([results.Y.tp, results.Y.fp, results.Y.fn, results.Y.diagnostics.duplicate], [1, 1, 0, 1]);
  assert.deepEqual(results.Y.fallback, { events: 2, reasons: { timeout: 1, alignment: 1 } });
  assert.equal(results.A.precision, null);
  assert.equal(paired['L-A'].ci95.precision.valid, 0);
  assert.equal(paired['L-R'].meaning!.fixed, 1);
  assert.deepEqual(paired['L-R'].ci95.meaning, { valid: 10000, low: 1, high: 1 });
  assert.equal(focus[conceptId].sufficient, false);
  assert.equal(focus[conceptId].paired['L-R'].delta.precision, 1);
});

test('unselected roles, unsafe spans, abstentions and missing candidates stay distinct', () => {
  const rows = Array.from({ length: 4 }, (_, i) => ({ ...row, id: String(i) }));
  const predictions = rows.map(({ id }) => ({ ...p, id, R: [], S: [], L: [], Y: [] }));
  const traces: Traces[] = rows.map(({ id }, i) => {
    const failure = (['role', 'span', 'abstention'] as const)[i];
    const trace: Trace = {
      conceptId,
      trigger: spans[0],
      failure,
      sense: i === 1 ? 'perfect' : null,
      explanation: null,
      spans: [],
    };
    return { id, R: [], S: [], L: i === 3 ? [] : [trace], Y: [] };
  });
  const { results } = report(rows, predictions, undefined, traces).sets.passages;
  assert.deepEqual(results.L.diagnostics.missByStage, { role: 1, span: 1, abstention: 1, other: 0 });
  assert.equal(results.L.diagnostics.noCandidate, 1);
  assert.equal(results.Y.diagnostics.noCandidate, 4);
  assert.equal(results.L.diagnostics.explanation, null);
});

test('a different trigger in the same span cannot explain a missed label', () => {
  const labelled = { ...row, expected: [{ ...row.expected[0], trigger: spans[0] }] };
  const rejected: Trace = {
    conceptId,
    trigger: spans[1],
    failure: 'role',
    sense: null,
    explanation: null,
    spans: [],
  };
  const traces = [{ id: row.id, R: [rejected], S: [], L: [rejected], Y: [{ ...rejected, trigger: spans[0] }] }];
  const { results } = report([labelled], [{ ...p, R: [], S: [], L: [], Y: [] }], undefined, traces).sets.passages;
  const plain = results.L.diagnostics;
  const syntax = results.Y.diagnostics;
  assert.equal(results.R.diagnostics.noCandidate, 1);
  assert.deepEqual([plain.noCandidate, plain.rejectedCandidate, plain.missByStage?.role], [1, 0, 0]);
  assert.deepEqual([syntax.noCandidate, syntax.rejectedCandidate, syntax.missByStage?.role], [0, 1, 1]);
});

test('paired bootstrap keeps related sources together and reports valid draws by domain', () => {
  const rows = [0, 1, 2].map((i) => ({
    ...row,
    id: String(i),
    domain: i === 2 ? 'technical' : 'subtitles',
    source: String(i),
    cluster: i === 2 ? 'another' : 'same',
  }));
  const predictions = rows.map(({ id }, i) => ({ ...p, id, L: i === 1 ? [] : [note], R: i === 1 ? [note] : [] }));
  const { sets } = report(rows, predictions);
  const { ci95 } = sets.passages.paired['L-R'];
  assert.equal(ci95.clusters, 2);
  assert.equal(ci95.strata, 2);
  assert.equal(ci95.recall.low, ci95.recall.high);
  assert.equal(sets.subtitles.paired['L-R'].delta.recall, 0);
  assert.equal(sets.technical.paired['L-R'].delta.recall, 1);
});

test('even full synthetic quotas and complete review cannot confirm a development run', () => {
  const rows: Item[] = [];
  for (const target of concepts)
    for (let i = 0; i < 40; i++) {
      const pair = target + '-' + Math.floor(i / 2);
      const positive = i < 20 ? i % 2 === 0 : i < 30;
      rows.push({
        id: target + i,
        text: row.text + ' ' + target + i,
        target,
        cluster: target + Math.floor(i / 10),
        pair,
        relation: i < 20 ? 'flip' : i < 30 ? 'positive' : 'negative',
        intent: 'test',
        expected: positive ? [{ conceptId: target, spans }] : [],
      });
    }
  for (const domain of domains)
    for (let i = 0; i < 120; i++) {
      const source = domain + Math.floor(i / 3);
      const expected = i < 60 ? row.expected : [{ conceptId: 'purpose', spans }];
      rows.push({
        ...row,
        expected,
        id: domain + i,
        text: row.text + ' ' + domain + i,
        domain,
        source,
        cluster: domain + Math.floor(i / 12),
      });
    }
  assert(sampleComplete(rows));
  assert(!sampleComplete(rows.slice(0, 660)));
  const predictions = rows.map(({ id, expected, domain }, i) => {
    const correct = expected.map((label) => ({ ...note, conceptId: label.conceptId }));
    const baseline = domain && i % 2 === 0 ? [] : correct;
    return { id, A: baseline, C: baseline, R: baseline, S: baseline, L: correct, Y: correct };
  });
  const fixture: Decisions = Object.fromEntries(
    blinded(rows, predictions).map(({ key }) => [key, { verdict: 'ok', reason: 'synthetic only' }]),
  );
  const result = report(rows, predictions, { first: fixture, second: fixture });
  assert.equal(result.confirmed, false);
  assert.equal(result.decision, null);
  assert.equal(result.sets.cases.results.Y.pairs!.passed, 240);
  const { sets } = result;
  const thresholds = gates(sets);
  assert.equal(thresholds.selected, 'clause');
  assert.equal(thresholds.gain['Y-L'], false);
  assert.equal(thresholds.hypotheses.purpose['L-R'], true);
  const { focus, paired } = sets.passages;
  const original = focus.purpose;
  focus.purpose = { ...original, sufficient: false };
  assert.deepEqual(gates(sets).insufficient, ['purpose']);
  assert.equal(gates(sets).selected, null);
  assert.equal(gates(sets).hypotheses.purpose['L-R'], null);
  assert.equal(gates(sets).hypotheses[conceptId]['L-R'], false);
  focus.purpose = original;
  paired['Y-L'] = { ...paired['Y-L'], delta: { precision: 0, recall: 0.05 } };
  sets.passages.paired['Y-L'].ci95.recall.low = 0.01;
  assert.equal(gates(sets).selected, 'clause-syntax');
  sets.passages.paired['Y-C'].ci95.recall.low = 0;
  assert.equal(gates(sets).selected, 'clause');
  sets.passages.paired['L-R'].ci95.recall.low = 0;
  assert.equal(gates(sets).selected, null);
  sets.cases.results.Y.byConcept.purpose.falseAlarms = 1;
  assert.equal(gates(sets).eligible.Y, false);
});
