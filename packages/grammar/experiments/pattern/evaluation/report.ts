import { methodNames, patternVariants as variants } from '../../shared/methods.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { read, location as idOf, evaluateSets, type Count } from '../../shared/evaluation.ts';
import { bootstrap, draws, seed, pairedRates } from '../../shared/bootstrap.ts';
import { score, validate } from '../../../scripts/score.ts';
import type { Prediction } from '../infer.ts';
import { normalize, type Note } from '../../../src/index.ts';

export const arms = variants;
type Arm = (typeof arms)[number];
export type Item = Parameters<typeof score>[0][number] & { cluster: string };
export type Decisions = Record<string, { verdict: 'ok' | 'wrong' | 'reversed'; reason?: string }>;

export function check(rows: Item[], predictions: Prediction[]) {
  validate(rows);
  assert.equal(rows.length, predictions.length);
  for (const [i, row] of rows.entries()) {
    const p = predictions[i];
    assert.equal(row.id, p.id, 'All predictions must be present and in order');
    assert(row.cluster);
    assert.equal(row.text, normalize(row.text));
    for (const arm of arms) {
      assert(Array.isArray(p[arm]));
      for (const note of p[arm]) {
        assert(note.explanation?.trim() && note.pattern?.trim());
      }
      validate([{ ...row, expected: p[arm] }]);
    }
  }
}
const reviewKey = (text: string, n: Note) =>
  createHash('sha256')
    .update(JSON.stringify([text, n.conceptId, n.pattern, n.explanation, n.spans.map((s) => [s.start, s.end])]))
    .digest('hex')
    .slice(0, 20);
export function blinded(rows: Item[], predictions: Prediction[]) {
  const bank = new Map<string, { key: string; text: string; note: Note }>();
  for (const [i, { text }] of rows.entries()) {
    for (const arm of arms) {
      for (const { conceptId, pattern, explanation, spans } of predictions[i][arm]) {
        const note = { conceptId, pattern, explanation, spans };
        const key = reviewKey(text, note);
        bank.set(key, { key, text, note });
      }
    }
  }
  return [...bank.values()].sort((a, b) => a.key.localeCompare(b.key));
}
function analyze(rows: Item[], predictions: Prediction[], arm: Arm, reviews?: Decisions) {
  const vetoes: Parameters<typeof score>[1] = [];
  let reversed = 0,
    empty = 0;
  for (const [idx, p] of predictions.entries()) {
    if (!p[arm].length) empty++;
    p[arm].forEach((n, index) => {
      const decision = reviews?.[reviewKey(rows[idx].text, n)];
      if (!decision || decision.verdict === 'ok') return;
      if (decision.verdict === 'reversed') reversed++;
      vetoes.push({ id: p.id, index, reason: decision.reason! });
    });
  }
  let i = 0;
  const { total, byConcept, cases } = score(rows, vetoes, () => predictions[i++][arm]);
  const details = cases.map((row, index) => {
    const correct = row.predictions.filter((p) => p.ok);
    const extra = row.predictions.filter((p) => !p.ok);
    return {
      cluster: rows[index].cluster,
      id: row.id,
      tp: correct.length,
      fp: extra.length,
      fn: row.missing.length,
      correct,
      extra,
      missing: row.missing,
    };
  });
  return { summary: { ...total, empty, reversed: reviews ? reversed : null, byConcept }, details };
}
type Detail = ReturnType<typeof analyze>['details'][number];
function changes(left: Detail[], right: Detail[]) {
  const diff = (a: Detail['correct'], b: Detail['correct']) => {
    const rest = b.map(idOf);
    return a
      .filter((n) => {
        const j = rest.indexOf(idOf(n));
        if (j < 0) return true;
        rest.splice(j, 1);
        return false;
      })
      .map(idOf);
  };
  const rows = left
    .map((a, i) => {
      const b = right[i];
      return {
        id: a.id,
        lost: diff(a.correct, b.correct),
        gained: diff(b.correct, a.correct),
        removed: diff(a.extra, b.extra),
        introduced: diff(b.extra, a.extra),
      };
    })
    .filter((r) => r.lost.length + r.gained.length + r.removed.length + r.introduced.length);
  const count = (key: 'lost' | 'gained' | 'removed' | 'introduced') => rows.reduce((n, r) => n + r[key].length, 0);
  return {
    lost: count('lost'),
    gained: count('gained'),
    removed: count('removed'),
    introduced: count('introduced'),
    rows,
  };
}
const pairs = [
  [0, 1],
  [1, 2],
  [0, 2],
] as const;
// Resample entire source documents or challenge families, with one common draw per arm.
function intervals(data: Record<Arm, (Count & { cluster: string })[]>) {
  const samples = data.A.map(({ cluster }, i) => ({
    cluster,
    stratum: 'all',
    counts: arms.flatMap((arm) => {
      const row = data[arm][i];
      assert.equal(cluster, row.cluster);
      return [row.tp, row.fp, row.fn];
    }),
  }));
  const { clusters, ci } = bootstrap(samples, (sum) => pairs.flatMap(([x, y]) => pairedRates(sum, y, x)));
  return pairs.map((_, i) => ({ clusters, precision: ci[2 * i], recall: ci[2 * i + 1] }));
}
function summarize(rows: Item[], predictions: Prediction[], reviews?: Decisions) {
  const runs = arms.map((arm) => analyze(rows, predictions, arm, reviews));
  const limits = intervals({ A: runs[0].details, B: runs[1].details, C: runs[2].details });
  const paired = Object.fromEntries(
    pairs.map(([x, y], index) => [
      arms[y] + '-' + arms[x],
      { ...changes(runs[x].details, runs[y].details), ci95: limits[index] },
    ]),
  );
  return {
    rows: rows.length,
    fallback: predictions.filter((p) => p.fallback).map((p) => [p.id, p.fallback]),
    results: Object.fromEntries(arms.map((a, i) => [a, runs[i].summary])),
    paired,
  };
}
export function validateDecisions(keys: string[], reviews: Decisions) {
  assert.deepEqual(Object.keys(reviews).sort(), [...keys].sort(), 'Missing or unexpected review keys');
  for (const d of Object.values(reviews)) {
    assert(['ok', 'wrong', 'reversed'].includes(d.verdict));
    if (d.verdict !== 'ok') assert(d.reason?.trim());
  }
}
export function report(rows: Item[], predictions: Prediction[], reviews?: Decisions) {
  check(rows, predictions);
  const blind = blinded(rows, predictions);
  if (reviews)
    validateDecisions(
      blind.map((r) => r.key),
      reviews,
    );
  const domains = [...new Set(rows.flatMap((r) => (r.domain ? [r.domain] : [])))];
  const sets = evaluateSets(rows, predictions, undefined, domains, (items, outputs) =>
    summarize(items, outputs, reviews),
  );
  return { methods: methodNames(arms), seed, draws, reviewed: !!reviews, reviewCount: blind.length, sets };
}
if (import.meta.main) {
  const [input, output, decisions] = process.argv.slice(2);
  console.log(JSON.stringify(report(read(input), read(output), decisions ? read(decisions) : undefined), null, 2));
}
