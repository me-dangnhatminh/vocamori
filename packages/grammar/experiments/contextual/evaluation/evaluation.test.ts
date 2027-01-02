import { draws } from '../../shared/bootstrap.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { concepts } from '../../../src/index.ts';
import { boundaries } from './diagnostics.ts';
import { intervals, type Sample } from './intervals.ts';
import { reviewKey, type Traces } from './protocol.ts';
import { report } from './report.ts';
import { blinded, check, type Item, type Prediction } from './protocol.ts';
import { form, reconcile, type Decisions } from './review.ts';

const target = 'present-perfect';
const note = {
  conceptId: target,
  pattern: 'have + V3',
  explanation: 'Đã ăn.',
  spans: [
    { start: 3, end: 7 },
    { start: 8, end: 13 },
  ],
};
const wrong = { ...note, explanation: 'Chưa ăn.' };
const answer = { conceptId: target, spans: note.spans, required: 'đã ăn', avoid: 'chưa ăn' };
const row: Item = {
  id: 'one',
  text: 'We have eaten.',
  expected: [answer],
  cluster: 'family',
  target,
  pair: 'meal',
  relation: 'flip',
  intent: 'Thay hành động bằng sở hữu.',
};
const rows: Item[] = [row, { ...row, id: 'two', text: 'We have bread.', expected: [] }];
const predictions: Prediction[] = [
  { id: 'one', A: [wrong], C: [wrong], R: [note], S: [note], fallback: { C: 'timeout,model', S: 'timeout' } },
  { id: 'two', A: [], C: [], R: [], S: [] },
];
const first: Decisions = {
  [reviewKey(row.text, note)]: { verdict: 'ok', reason: 'Affirmative' },
  [reviewKey(row.text, wrong)]: { verdict: 'reversed', reason: 'Negative' },
};

test('incomplete predictions, split clusters, contradictory pairs and duplicate answers are rejected', () => {
  check(rows, predictions);
  assert.throws(() => check(rows, predictions.slice(1)));
  assert.throws(() => check(rows, [...predictions].reverse()));
  assert.throws(() => check([row], [predictions[0]]), /Incomplete pair/);
  assert.throws(() => check([row, { ...rows[1], cluster: 'split' }], predictions), /Inconsistent/);
  assert.throws(() => check([row, { ...rows[1], expected: [answer] }], predictions), /Invalid relation/);
  assert.throws(() => check([{ ...row, expected: [answer, answer] }, rows[1]], predictions), /Duplicate answer/);
  assert.throws(() =>
    check(rows, [{ ...predictions[0], R: [{ ...note, spans: [{ start: 3, end: 100 }] }] }, predictions[1]]),
  );
});

test('review form strips internal metadata, deduplicates and safely embeds hostile text', () => {
  const text = '</script><script>alert("test")</script>';
  const leak = { ...note, secret: 'internal' };
  const bank = blinded([{ ...row, text }], [{ ...predictions[0], R: [leak] }]);
  assert.equal(bank.length, 2);
  const page = form(bank);
  assert(!page.includes(text));
  assert(!page.includes('internal'));
  assert(!page.includes('timeout'));
  assert(!page.includes(row.intent!));
  assert(page.includes('Ý cần có · đã ăn'));
  assert(page.includes("el('criteria').textContent"));
  assert(!page.includes('/*REVIEW*/'));
});

test('two complete reviews and exactly the disputed adjudications are required', () => {
  const keys = Object.keys(first);
  const second: Decisions = { ...first, [keys[1]]: { verdict: 'wrong', reason: 'Incorrect' } };
  assert.throws(() => reconcile(keys, { first, second: {} }), /missing/);
  assert.throws(() => reconcile(keys, { first, second }), /Adjudication/);
  assert.throws(() => reconcile(keys, { first, second, tieBreak: first }), /Unexpected/);
  assert.throws(
    () => reconcile(keys, { first, second, tieBreak: { [keys[1]]: { verdict: 'ok', reason: ' ' } } }),
    /Invalid/,
  );
  const result = reconcile(keys, { first, second, tieBreak: { [keys[1]]: first[keys[1]] } });
  assert.deepEqual(result.initialAgreement, { agreed: 1, total: 2, rate: 0.5 });
  assert.deepEqual(result.merged, first);
});

test('a rejected exact match is both FP and FN, transitions use only shared answers, failures remain in sample', () => {
  const evaluation = report(rows, predictions, { first, second: first });
  const { results, paired } = evaluation.sets.cases;
  assert.equal(evaluation.decision, null);
  assert.equal(evaluation.before!.cases.results.A.tp, 1);
  assert.equal(evaluation.before!.cases.results.A.reversed, null);
  assert.deepEqual([results.A.tp, results.A.fp, results.A.fn, results.A.reversed], [0, 1, 1, 1]);
  assert.equal(results.A.diagnostics.explanation, 1);
  assert.equal(results.A.pairs!.passed, 0);
  assert.equal(results.S.pairs!.passed, 1);
  assert.equal(results.S.empty, 1);
  assert.deepEqual(results.C.fallback, { events: 2, reasons: { model: 1, timeout: 1 } });
  assert.equal(results.S.fallback.events, 1);
  const diff = paired['R-A'];
  assert.equal(diff.intersection, 1);
  assert.equal(diff.gained, 1);
  assert.equal(diff.meaning!.fixed, 1);
  assert.equal(diff.meaning!.hiddenWrong, 0);
  assert.deepEqual(diff.ci95.meaning, { valid: draws, low: 1, high: 1 });
});

test('duplicate, suppressed and newly reversed notes are counted separately', () => {
  const data = [{ ...predictions[0], A: [wrong, note], C: [note], R: [], S: [wrong] }, predictions[1]];
  const { results, paired } = report(rows, data, { first, second: first }).sets.cases;
  assert.equal(results.A.tp, 1);
  assert.equal(results.A.fp, 1);
  assert.equal(results.A.diagnostics.duplicate, 1);
  assert.equal(results.A.reversed, 1);
  assert.equal(results.R.precision, null);
  assert.equal(results.R.fn, 1);
  assert.equal(paired['R-A'].meaning!.hiddenWrong, 1);
  assert.equal(paired['R-A'].meaning!.hiddenCorrect, 1);
  assert.equal(paired['R-A'].intersection, 0);
  assert.equal(paired['S-C'].meaning!.regressed, 1);
  assert.equal(paired['S-C'].newReversals, 1);
  assert.equal(paired['R-A'].ci95.precision.valid, 0);
});

test('overlap is one-to-one and can reassign a broad prediction between neighboring answers', () => {
  const label = (start: number, end: number) => ({ conceptId: target, spans: [{ start, end }] });
  const expected = [label(0, 5), label(6, 10)];
  assert.equal(boundaries(expected, [label(0, 10)]).size, 1);
  assert.equal(boundaries(expected, [label(0, 10), label(2, 3)]).size, 2);
  assert.equal(boundaries(expected, [label(5, 6)]).size, 0);
});

test('trace diagnostics distinguish abstention, no candidate and shifted boundary, with no invented decisions', () => {
  const n = { ...note, spans: [{ start: 3, end: 13 }] };
  const passage: Item = { id: 'p', text: row.text, expected: [answer], cluster: 'source', domain: 'prose' };
  const data: Prediction[] = [{ id: 'p', A: [n], C: [], R: [], S: [] }];
  const traces: Traces[] = [
    { id: 'p', R: [{ conceptId: target, trigger: note.spans[0], sense: null, explanation: null, spans: [] }], S: [] },
  ];
  assert.throws(() => check([passage], data, []));
  assert.throws(() => check([passage], [{ ...data[0], R: [n] }], traces), /Trace mismatch/);
  const evaluation = report([passage], data, undefined, traces);
  assert.equal(evaluation.pending, 1);
  assert.equal(evaluation.initialAgreement, null);
  const { results, paired } = evaluation.sets.passages;
  assert.equal(results.A.diagnostics.boundary, 1);
  assert.equal(results.S.diagnostics.noCandidate, 1);
  assert.equal(results.R.diagnostics.rejectedCandidate, 1);
  assert.equal(results.R.diagnostics.abstained, 1);
  assert.equal(results.C.diagnostics.untracedMiss, 1);
  assert.equal(paired['S-C'].meaning, null);
  assert.equal(evaluation.sets.prose.absent.length, 11);
});

test('resample intact clusters inside each stratum with the same draws across arms', () => {
  const sample = (stratum: string, cluster: string, hit: boolean): Sample => {
    const good = { tp: 1, fp: 0, fn: 0 },
      bad = { tp: 0, fp: 1, fn: 1 };
    return {
      stratum,
      cluster,
      counts: { A: hit ? bad : good, C: bad, R: hit ? good : bad, S: bad },
      shared: Array.from({ length: 4 }, () => ({ n: 1, net: hit ? 1 : -1 })),
    };
  };
  const data = [sample('x', 'a', true), sample('x', 'a', false), sample('y', 'b', true)];
  const [ra, sc] = intervals(data, true);
  assert.equal(ra.clusters, 2);
  assert.equal(ra.strata, 2);
  assert.equal(ra.recall.low, ra.recall.high);
  assert.equal(ra.meaning!.low, 1 / 3);
  assert.deepEqual(sc.precision, { valid: draws, low: 0, high: 0 });
  const split = [...data, { ...data[1], cluster: 'c' }];
  const bounds = intervals(split, true);
  assert(bounds[0].recall.low! < bounds[0].recall.high!);
  assert.deepEqual(intervals(split, true), bounds);
});

test('an added correction alongside a duplicate does not hide a previously wrong note', () => {
  const data = [{ ...predictions[0], R: [wrong, note] }, predictions[1]];
  const { meaning } = report(rows, data, { first, second: first }).sets.cases.paired['R-A'];
  assert.equal(meaning!.fixed, 1);
  assert.equal(meaning!.hiddenWrong, 0);
});

test('the planned quotas alone cannot trigger a decision, and identical results show no incremental benefit', () => {
  const items: Item[] = [];
  for (const conceptId of concepts) {
    for (let i = 0; i < 40; i++) {
      const pair = conceptId + '-' + Math.floor(i / 2);
      const positive = i < 20 ? i % 2 === 0 : i < 30;
      items.push({
        ...row,
        id: conceptId + '-' + i,
        text: row.text + ' ' + i,
        cluster: pair,
        target: conceptId,
        pair,
        relation: i < 20 ? 'flip' : i < 30 ? 'positive' : 'negative',
        expected: positive ? [{ ...answer, conceptId }] : [],
      });
    }
  }
  for (const domain of ['prose', 'technical', 'subtitles']) {
    for (let i = 0; i < 60; i++) {
      items.push({
        id: domain + i,
        domain,
        text: row.text + ' ' + domain + ' ' + i,
        cluster: domain + Math.floor(i / 3),
        expected: [answer],
      });
    }
  }
  const data = items.map(({ id, expected }) => {
    const notes = expected.map(({ conceptId }) => ({ ...note, conceptId }));
    return { id, A: notes, C: notes, R: notes, S: notes };
  });
  const before = report(items, data);
  assert.equal(before.sampleComplete, true);
  assert.equal(before.decision, null);
  assert.equal(before.sets.cases.results.A.pairs!.passed, 240);
  assert.equal(before.sets.passages.paired['S-R'].ci95.clusters, 60);
  const fixture: Decisions = Object.fromEntries(
    blinded(items, data).map(({ key }) => [key, { verdict: 'ok', reason: 'test only' }]),
  );
  const result = report(items, data, { first: fixture, second: fixture });
  assert.deepEqual(result.decision?.eligible, { R: true, S: true });
  assert.deepEqual(result.methods, { A: 'pattern', C: 'pattern-syntax', R: 'contextual', S: 'contextual-syntax' });
  assert.equal(result.decision?.selected, 'pattern');
  assert.equal(result.sets.cases.paired['R-A'].meaningImproved, false);
});
