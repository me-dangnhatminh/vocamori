import { analyze, change, transitions, boundaries } from '../../contextual/evaluation/diagnostics.ts';
import { intervals, comparisons } from '../../contextual/evaluation/intervals.ts';
import { concepts } from '../../../src/index.ts';
import {
  group,
  location,
  project,
  reviewKey,
  type Arm,
  type Item,
  type Prediction,
  type Trace,
  type Traces,
} from './protocol.ts';
import type { Final } from './review.ts';

export function allArms<T>(fn: (arm: Arm) => T) {
  return { A: fn('A'), C: fn('C'), R: fn('R'), S: fn('S'), L: fn('L'), Y: fn('Y') };
}

type Detail = ReturnType<typeof analyze>['details'][number];
type Runs = Record<Arm, Detail[]>;

function pairs(rows: Item[], details: Detail[]) {
  const outcomes = [
    ...group(
      rows.map((row, i) => ({ ...row, ok: !details[i].fp && !details[i].fn })),
      (r) => r.pair!,
    ).values(),
  ].map((pair) => ({
    pair: pair[0].pair,
    target: pair[0].target,
    relation: pair[0].relation,
    ok: pair.every((r) => r.ok),
  }));
  const counts = (subset: typeof outcomes) => ({ passed: subset.filter((x) => x.ok).length, total: subset.length });
  return {
    ...counts(outcomes),
    byRelation: Object.fromEntries(
      ['positive', 'negative', 'flip'].map((k) => [k, counts(outcomes.filter((x) => x.relation === k))]),
    ),
    byTarget: Object.fromEntries(concepts.map((k) => [k, counts(outcomes.filter((x) => x.target === k))])),
    failed: outcomes.filter((x) => !x.ok).map((x) => x.pair),
  };
}

// Attribute only missing labels with a matching trigger. Do not count a
// correctly rejected alternative as an error or a failed span as abstention.
function failures(rows: Item[], details: Detail[], traces: Traces[], arm: 'L' | 'Y' | 'R' | 'S') {
  let noCandidate = 0;
  const counts = { role: 0, abstention: 0, span: 0, other: 0 };
  for (const [i, { shared, notes }] of details.entries()) {
    const missing = rows[i].expected.filter((label) => !shared.some((s) => s.answer === label));
    const overlap = boundaries(
      missing,
      notes.filter((n) => !shared.some((s) => location(n) === location(s.answer))),
    );
    for (const [j, label] of missing.entries()) {
      if (overlap.has(j)) continue;
      const candidate: Trace | undefined = traces[i][arm].find(
        (t) =>
          t.conceptId === label.conceptId &&
          (label.trigger
            ? label.trigger.start === t.trigger.start && label.trigger.end === t.trigger.end
            : label.spans.some((s) => s.start < t.trigger.end && t.trigger.start < s.end)),
      );
      if (candidate) counts[candidate.failure ?? 'other']++;
      else noCandidate++;
    }
  }
  return {
    noCandidate,
    rejectedCandidate: counts.role + counts.abstention + counts.span + counts.other,
    missByStage: arm === 'L' || arm === 'Y' ? counts : null,
  };
}

export function measure(rows: Item[], predictions: Prediction[], review?: Final, traces?: Traces[]) {
  const clauses = predictions.map(project);
  const clauseTraces = traces?.map(({ id, L, Y }) => ({ id, R: L, S: Y }));
  return allArms((arm) => {
    const added = arm === 'L' || arm === 'Y';
    const { summary, details } = added
      ? analyze(rows, clauses, arm === 'L' ? 'R' : 'S', review?.decisions, clauseTraces)
      : analyze(rows, predictions, arm, review?.decisions, traces);
    const statementAsQuestion = review
      ? details.reduce(
          (sum, d, i) => sum + d.notes.filter((n) => review.asQuestions.has(reviewKey(rows[i].text, n))).length,
          0,
        )
      : null;
    return {
      details,
      result: {
        ...summary,
        statementAsQuestion,
        diagnostics: {
          ...summary.diagnostics,
          ...(traces && arm !== 'A' && arm !== 'C' ? failures(rows, details, traces, arm) : { missByStage: null }),
        },
        pairs: rows[0].domain ? null : pairs(rows, details),
      },
    };
  });
}

export function filterConcept(rows: Item[], runs: Runs, conceptId: string) {
  const matches = (n: { conceptId: string }) => n.conceptId === conceptId;
  return allArms((arm) =>
    runs[arm].map((d, i) => {
      const notes = d.notes.filter(matches);
      const tp = notes.filter((n) => n.ok).length;
      return {
        ...d,
        notes,
        tp,
        fp: notes.length - tp,
        fn: rows[i].expected.filter(matches).length - tp,
        shared: d.shared.filter((s) => matches(s.answer)),
        reversed: d.reversed.filter(matches),
      };
    }),
  );
}

type Scores = Record<Arm, { precision: number | null; recall: number | null }>;
export function contrasts(rows: Item[], runs: Runs, scores: Scores, reviewed: boolean) {
  // Both projections restart the frozen stratified bootstrap at the same seed.
  // R-A, S-C, S-R, S-A become new-vs-control, syntax increment and direct vs A.
  function compare(a: 'A' | 'R', c: 'C' | 'S') {
    const keys = { A: a, C: c, R: 'L', S: 'Y' } as const;
    const pairs = comparisons.map(([x, y]) => [keys[x], keys[y]] as const);
    const changes = pairs.map(([x, y]) => runs[x].map((d, i) => change(d, runs[y][i])));
    const limits = intervals(
      rows.map((r, i) => ({
        stratum: r.domain ?? r.target!,
        cluster: r.cluster,
        counts: { A: runs[a][i], C: runs[c][i], R: runs.L[i], S: runs.Y[i] },
        shared: changes.map((ds) => ds[i].shared),
      })),
      reviewed,
    );
    return pairs.map(([x, y], i) => {
      function delta(metric: 'precision' | 'recall') {
        const left = scores[x][metric],
          right = scores[y][metric];
        return left === null || right === null ? null : left - right;
      }
      const ci95 = limits[i];
      return [
        x + '-' + y,
        {
          ...transitions(changes[i], reviewed),
          hidden: changes[i].reduce((sum, d) => sum + d.hidden, 0),
          delta: { precision: delta('precision'), recall: delta('recall') },
          ci95,
        },
      ] as const;
    });
  }
  return Object.fromEntries([...compare('A', 'C'), ...compare('R', 'S').slice(0, 2)]);
}
