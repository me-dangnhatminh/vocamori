import { methodNames } from '../../methods.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { score, validate } from '../../../scripts/score.ts';
import type { Prediction } from '../infer.ts';
import { normalize, type Note } from '../../../src/index.ts';

export const arms = ['A', 'B', 'C'] as const;
type Arm = (typeof arms)[number];
export type Item = Parameters<typeof score>[0][number] & { cluster: string };
type Count = { tp: number; fp: number; fn: number };
export type Decisions = Record<string, { verdict: 'ok' | 'wrong' | 'reversed'; reason?: string }>;
export const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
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
const idOf = (n: Pick<Note, 'conceptId' | 'spans'>) =>
  JSON.stringify([n.conceptId, n.spans.map((s) => [s.start, s.end])]);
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
export const seed = 20270102;
const draws = 10000;
const pairs = [
  [0, 1],
  [1, 2],
  [0, 2],
] as const;
// Resample entire source documents or challenge families, with one common draw per arm.
export function intervals(data: Record<Arm, (Count & { cluster: string })[]>) {
  let state = seed;
  const clusters = new Map<string, Count[]>();
  for (const [i, { cluster }] of data.A.entries()) {
    const group = clusters.get(cluster) ?? arms.map(() => ({ tp: 0, fp: 0, fn: 0 }));
    clusters.set(cluster, group);
    arms.forEach((arm, j) => {
      const row = data[arm][i];
      assert.equal(cluster, row.cluster);
      group[j].tp += row.tp;
      group[j].fp += row.fp;
      group[j].fn += row.fn;
    });
  }
  const population = [...clusters.values()];
  const values = pairs.map(() => ({ precision: [] as number[], recall: [] as number[] }));
  for (let d = 0; d < draws; d++) {
    const counts = arms.map(() => ({ tp: 0, fp: 0, fn: 0 }));
    for (let j = 0; j < population.length; j++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      const group = population[Math.floor((state / 2 ** 32) * population.length)];
      for (let k = 0; k < 3; k++) {
        counts[k].tp += group[k].tp;
        counts[k].fp += group[k].fp;
        counts[k].fn += group[k].fn;
      }
    }
    const precision = counts.map((x) => x.tp / (x.tp + x.fp));
    const recall = counts.map((x) => x.tp / (x.tp + x.fn));
    for (const [index, [x, y]] of pairs.entries()) {
      if (Number.isFinite(precision[y] - precision[x])) values[index].precision.push(precision[y] - precision[x]);
      if (Number.isFinite(recall[y] - recall[x])) values[index].recall.push(recall[y] - recall[x]);
    }
  }
  function ci(v: number[]) {
    v.sort((a, b) => a - b);
    return {
      valid: v.length,
      low: v[Math.floor(v.length * 0.025)] ?? null,
      high: v[Math.ceil(v.length * 0.975) - 1] ?? null,
    };
  }
  return values.map((v) => ({ clusters: population.length, precision: ci(v.precision), recall: ci(v.recall) }));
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
  const domains = ['cases', 'passages', ...new Set(rows.flatMap((r) => (r.domain ? [r.domain] : [])))];
  const sets: Record<string, ReturnType<typeof summarize>> = {};
  for (const name of domains) {
    const indices = rows.flatMap((r, i) =>
      (name === 'cases' ? !r.domain : name === 'passages' ? !!r.domain : r.domain === name) ? [i] : [],
    );
    if (indices.length)
      sets[name] = summarize(
        indices.map((i) => rows[i]),
        indices.map((i) => predictions[i]),
        reviews,
      );
  }
  return { methods: methodNames(arms), seed, draws, reviewed: !!reviews, reviewCount: blind.length, sets };
}
if (import.meta.main) {
  const [input, output, decisions] = process.argv.slice(2);
  console.log(JSON.stringify(report(read(input), read(output), decisions ? read(decisions) : undefined), null, 2));
}
