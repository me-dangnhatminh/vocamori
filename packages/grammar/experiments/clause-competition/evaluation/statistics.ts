import { group } from '../../shared/evaluation.ts';
import { analyze, change, transitions } from '../../contextual/evaluation/diagnostics.ts';
import { bootstrap, interval, contrastMetrics } from '../../shared/bootstrap.ts';
import { variants, focus, type Method } from '../methods.ts';
import { reviewKey, type Item, type Prediction } from './protocol.ts';
import type { Final } from './review.ts';

const comparisons = [
  ['L', 'R'],
  ['D', 'L'],
  ['M', 'L'],
  ['DM', 'M'],
  ['DM', 'D'],
  ['DM', 'L'],
  ['DM', 'R'],
  ['DM', 'A'],
] as const;
export function all<T>(fn: (m: Method) => T) {
  return Object.fromEntries(variants.map((a) => [a, fn(a)])) as Record<Method, T>;
}
type Detail = ReturnType<typeof analyze>['details'][number];
export type Runs = Record<Method, Detail[]>;
export function measure(rows: Item[], predictions: Prediction[], review?: Final) {
  return all((a) => {
    const { details, summary } = analyze(
      rows,
      predictions.map((p) => ({ id: p.id, A: p[a], R: [], C: [], S: [] })),
      'A',
      review?.decisions,
    );
    const statementAsQuestion = review
      ? details.reduce(
          (n, d, i) => n + d.notes.filter((note) => review.asQuestions.has(reviewKey(rows[i].text, note))).length,
          0,
        )
      : null;
    return { details, result: { ...summary, statementAsQuestion } };
  });
}
const rate = (a: number, b: number) => (b ? a / b : null);
const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
export function contrasts(rows: Item[], runs: Runs, reviewed: boolean) {
  const pairs = comparisons.map(([a, b]) => ({ a, b, changes: runs[a].map((x, i) => change(x, runs[b][i])) }));
  const items = rows.map((r, i) => ({
    stratum: r.domain ?? r.target!,
    cluster: r.cluster,
    counts: [
      ...variants.flatMap((a) => {
        const d = runs[a][i];
        return [d.tp, d.fp, d.fn];
      }),
      ...pairs.flatMap(({ changes }) => [changes[i].shared.net, changes[i].shared.n]),
    ],
  }));
  const metrics = contrastMetrics(variants, comparisons, reviewed);
  const total = metrics(items.reduce((acc, r) => r.counts.map((v, i) => v + (acc[i] ?? 0)), [] as number[]));
  const { ci, clusters, strata } = bootstrap(items, metrics);
  const value = (i: number) => (Number.isFinite(total[i]) ? total[i] : null);
  return Object.fromEntries(
    pairs.map(({ a, b, changes }, j) => {
      const i = j * 3;
      return [
        a + '-' + b,
        {
          ...transitions(changes, reviewed),
          hidden: changes.reduce((s, d) => s + d.hidden, 0),
          delta: { precision: value(i), recall: value(i + 1) },
          ci95: { clusters, strata, precision: ci[i], recall: ci[i + 1], meaning: reviewed ? ci[i + 2] : null },
        },
      ] as const;
    }),
  );
}
export function pairs(rows: Item[], runs: Runs, reviewed = false) {
  const allPairs = [
    ...group(
      rows.map((r, i) => ({ ...r, i })),
      (r) => r.pair!,
    ).values(),
  ].map((pair) => {
    const { pair: id, target, relation, cluster } = pair[0];
    const ok = all((a) => pair.every(({ i }) => !runs[a][i].fp && !runs[a][i].fn));
    const changes = Object.fromEntries(
      [
        ['DM', 'M'],
        ['D', 'L'],
      ].map(([a, b]) => [
        a + '-' + b,
        transitions(
          pair.map(({ i }) => change(runs[a as Method][i], runs[b as Method][i])),
          reviewed,
        ),
      ]),
    );
    return { id, target, relation, cluster, ok, changes };
  });
  const subset = allPairs.filter((r) => focus.some((id) => id === r.target));
  const count = (xs: typeof subset) =>
    all((a) => {
      const passed = xs.filter((x) => x.ok[a]).length;
      return { passed, total: xs.length, rate: rate(passed, xs.length) };
    });
  const results = count(subset);
  const limits = subset.length
    ? bootstrap(
        subset.map((r) => ({
          stratum: r.target!,
          cluster: r.cluster,
          counts: [1, ...variants.map((a) => Number(r.ok[a]))],
        })),
        (s) => comparisons.map(([a, b]) => (s[1 + variants.indexOf(a)] - s[1 + variants.indexOf(b)]) / s[0]),
      )
    : null;
  return {
    all: count(allPairs),
    focus: results,
    byRelation: Object.fromEntries(
      ['flip', 'positive', 'negative'].map((k) => [k, count(subset.filter((r) => r.relation === k))]),
    ),
    byTarget: Object.fromEntries([...group(allPairs, (r) => r.target!)].map(([k, rs]) => [k, count(rs)])),
    paired: Object.fromEntries(
      comparisons.map(
        ([a, b], j) =>
          [
            a + '-' + b,
            {
              delta: diff(results[a].rate, results[b].rate),
              ci95: limits?.ci[j] ?? interval([]),
              gained: subset.filter((r) => r.ok[a] && !r.ok[b]).map((r) => r.id),
              lost: subset.filter((r) => !r.ok[a] && r.ok[b]).map((r) => r.id),
            },
          ] as const,
      ),
    ),
    outcomes: allPairs,
  };
}
