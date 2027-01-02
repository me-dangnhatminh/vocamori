import { concepts } from '../../../src/index.ts';
import { methods } from '../methods.ts';
import type { Sets } from './report.ts';
type Results = Sets[string]['results'];
const meets = (v: number | null, min: number) => v !== null && v >= min - 1e-12;
export function eligible(cases: Results, passages: Results) {
  return (
    [cases, passages].every(
      ({ DM, A }) =>
        meets(DM.precision, 0.95) &&
        meets(DM.recall, 0.7) &&
        DM.reversed === 0 &&
        A.recall !== null &&
        meets(DM.recall, A.recall - 0.02),
    ) &&
    concepts.every((id) => {
      const g = cases.DM.byConcept[id];
      return g?.positive === 20 && g.negative === 20 && g.hits >= 14 && g.falseAlarms === 0;
    })
  );
}
export function gates({ cases, passages }: Sets) {
  const qualified = eligible(cases.results, passages.results);
  const both = [cases, passages];
  const primary =
    cases.pairs!.focus.DM.total === 140 &&
    (cases.pairs!.paired['DM-M'].ci95.low ?? 0) > 0 &&
    both.every((s) => meets(s.paired['DM-M'].delta.recall, -0.02));
  const gain = Object.fromEntries(
    ['DM-L', 'DM-R', 'DM-A'].map((key) => {
      const natural = passages.paired[key];
      const improves = (metric: 'precision' | 'recall', other: 'precision' | 'recall', min: number) =>
        meets(natural.delta[metric], min) &&
        (natural.ci95[metric].low ?? 0) > 0 &&
        both.every((s) => meets(s.paired[key].delta[other], -0.02));
      return [key, improves('precision', 'recall', 0.02) || improves('recall', 'precision', 0.05)];
    }),
  );
  const insufficient = concepts.filter((id) => !passages.support[id].sufficient);
  const priorFocus = ['purpose', 'present-perfect'].every((id) => !insufficient.includes(id));
  const hypotheses = Object.fromEntries(
    ['purpose', 'present-perfect'].map((id) => {
      const metric = id === 'purpose' ? 'recall' : 'precision';
      const other = metric === 'precision' ? 'recall' : 'precision';
      const { delta, ci95 } = passages.regression![id].paired['L-R'];
      const low = ci95[metric].low;
      return [
        id,
        insufficient.includes(id) || low === null || delta[other] === null
          ? null
          : low > 0 && meets(delta[other], -0.02),
      ];
    }),
  );
  const meaningImproved = Object.fromEntries(
    Object.entries(passages.paired).map(([key, v]) => [
      key,
      v.ci95.meaning?.low == null ? null : v.ci95.meaning.low > 0,
    ]),
  );
  return {
    hypotheses,
    eligible: qualified,
    primary,
    gain,
    insufficient,
    meaningImproved,
    selected: qualified && primary && priorFocus && Object.values(gain).every(Boolean) ? methods.DM : null,
  };
}
