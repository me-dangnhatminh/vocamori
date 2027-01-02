import assert from 'node:assert/strict';
import type { Note } from '../../../src/index.ts';
import { analyze, change, transitions } from '../../contextual/evaluation/diagnostics.ts';
import { check, group } from '../../contextual/evaluation/protocol.ts';
import type { Item } from '../evaluation/protocol.ts';
import { draws, seed } from '../evaluation/statistics.ts';
import { families } from '../engine/candidates.ts';
import { focus } from '../methods.ts';

export const methods = ['A', 'R', 'M', 'DM'] as const;
export const suffix = { base: '', full: '+', verbs: ':VB' } as const;
type Key = `${(typeof methods)[number]}${(typeof suffix)[keyof typeof suffix]}`;
export const configs = (['base', 'full', 'verbs'] as const).flatMap((mode) =>
  methods.map((method) => ({ method, mode, key: `${method}${suffix[mode]}` as Key })),
);
export function configurations<T>(fn: (key: Key) => T) {
  return Object.fromEntries(configs.map(({ key }) => [key, fn(key)])) as Record<Key, T>;
}
export type Prediction = { id: string; notes: Record<Key, Note[]> };
type Run = ReturnType<typeof analyze>;
type Runs = Record<Key, Run>;
const focused = (row: Item) => focus.some((id) => id === row.target);

function validate(rows: Item[], predictions: Prediction[]) {
  const expected = configs.map((c) => c.key).sort();
  for (const p of predictions) assert.deepEqual(Object.keys(p.notes).sort(), expected, 'Incomplete configuration set');
  // Reuse the frozen four-slot validator only for input, span and pair checks.
  for (const tail of Object.values(suffix))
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

type Pair = { indices: number[]; focus: boolean };
const passed = (run: Run, pair: Pair) => pair.indices.every((i) => !run.details[i].fp && !run.details[i].fn);
function pairScore(run: Run, pairs: Pair[]) {
  if (!pairs.length) return null;
  const count = pairs.filter((pair) => passed(run, pair)).length;
  return { passed: count, total: pairs.length, rate: count / pairs.length };
}

// Two positive/negative terms let the same sample estimate both a difference and
// (DM+ - M+) - (DM - M). No marginal intervals are subtracted from one another.
type Contrast = { name: string; after: Key; before: Key; subtract?: [Key, Key] };
function comparisons(): Contrast[] {
  const list: Contrast[] = [];
  function add(a: Key, b: Key) {
    list.push({ name: a + ' vs ' + b, after: a, before: b });
  }
  for (const tail of ['+', ':VB'] as const) {
    for (const [i, a] of methods.entries()) {
      add(`${a}${tail}`, a);
      for (const b of methods.slice(0, i)) add(`${a}${tail}`, `${b}${tail}`);
    }
  }
  add('DM', 'M');
  for (const a of methods) add(`${a}+`, `${a}:VB`);
  return list;
}
const contrasts = comparisons();
const interaction: Contrast = { name: 'interaction', after: 'DM+', before: 'M+', subtract: ['DM', 'M'] };
const metrics = ['precision', 'recall', 'pairs', 'focus'] as const;
function interval(values: number[]) {
  values.sort((a, b) => a - b);
  return {
    valid: values.length,
    low: values[Math.floor(values.length * 0.025)] ?? null,
    high: values[Math.ceil(values.length * 0.975) - 1] ?? null,
  };
}

function bootstrap(rows: Item[], runs: Runs, pairs: Pair[]) {
  // Each pair belongs to one cluster and contributes once, at its first row.
  const first = new Map(pairs.map((pair) => [pair.indices[0], pair]));
  const offsets = configurations((k) => configs.findIndex((c) => c.key === k) * 5);
  const width = configs.length * 5 + 2;
  const total = new Float64Array(width);
  const add = (a: Float64Array, b: Float64Array) => {
    for (let i = 0; i < width; i++) a[i] += b[i];
  };
  const groups = group(
    rows.map((r, i) => ({ ...r, i })),
    (r) => r.domain ?? r.target!,
  );
  const strata = [...groups.values()].map((items) =>
    [...group(items, (r) => r.cluster).values()].map((cluster) => {
      const counts = new Float64Array(width);
      for (const { i } of cluster) {
        const pair = first.get(i);
        if (pair) counts[width - 2]++;
        if (pair?.focus) counts[width - 1]++;
        for (const { key } of configs) {
          const k = offsets[key],
            d = runs[key].details[i];
          counts[k] += d.tp;
          counts[k + 1] += d.fp;
          counts[k + 2] += d.fn;
          if (pair && passed(runs[key], pair)) {
            counts[k + 3]++;
            if (pair.focus) counts[k + 4]++;
          }
        }
      }
      add(total, counts);
      return counts;
    }),
  );
  const tests = [...contrasts, interaction].map(({ after, before, subtract }) => ({
    a: offsets[after],
    b: offsets[before],
    sub: subtract?.map((k) => offsets[k]),
    values: metrics.map(() => [] as number[]),
  }));
  function rates(s: Float64Array) {
    for (const { key } of configs) {
      const k = offsets[key],
        tp = s[k];
      s[k] = tp / (tp + s[k + 1]);
      s[k + 1] = tp / (tp + s[k + 2]);
      s[k + 2] = s[k + 3] / s[width - 2];
      s[k + 3] = s[k + 4] / s[width - 1];
    }
  }
  function delta(s: Float64Array, t: (typeof tests)[number], i: number) {
    return s[t.a + i] - s[t.b + i] - (t.sub ? s[t.sub[0] + i] - s[t.sub[1] + i] : 0);
  }
  rates(total);
  let state = seed;
  const sample = new Float64Array(width);
  for (let draw = 0; draw < draws; draw++) {
    sample.fill(0);
    for (const clusters of strata)
      for (let i = 0; i < clusters.length; i++) {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        add(sample, clusters[Math.floor((state / 2 ** 32) * clusters.length)]);
      }
    rates(sample);
    for (const t of tests)
      for (let i = 0; i < metrics.length; i++) {
        const value = delta(sample, t, i);
        if (Number.isFinite(value)) t.values[i].push(value);
      }
  }
  return tests.map((t) => ({
    delta: Object.fromEntries(
      metrics.map((name, i) => {
        const v = delta(total, t, i);
        return [name, Number.isFinite(v) ? v : null];
      }),
    ),
    ci95: {
      clusters: strata.flat().length,
      strata: strata.length,
      precision: interval(t.values[0]),
      recall: interval(t.values[1]),
      pairs: interval(t.values[2]),
      focus: interval(t.values[3]),
    },
  }));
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
  const pairs = [...group(paired, (x) => x.row.pair!).values()].map((rs) => ({
    indices: rs.map((x) => x.i),
    focus: focused(rs[0].row),
  }));
  const intervals = bootstrap(rows, runs, pairs);
  const results = contrasts.map(({ name, after, before }, j) => {
    const changes = runs[after].details.map((d, i) => change(d, runs[before].details[i]));
    return [name, { ...transitions(changes, false), ...intervals[j] }] as const;
  });
  return {
    decision: null,
    rows: rows.length,
    seed,
    draws,
    metrics: configurations((key) => ({
      ...runs[key].summary,
      scoped: scoped(runs[key]),
      pairs: {
        all: pairScore(runs[key], pairs),
        focus: pairScore(
          runs[key],
          pairs.filter((p) => p.focus),
        ),
      },
    })),
    comparisons: Object.fromEntries(results),
    interaction: intervals[contrasts.length],
  };
}
