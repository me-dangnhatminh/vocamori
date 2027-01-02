import assert from 'node:assert/strict';
import { draws, seed } from '../../contextual/evaluation/intervals.ts';
import { methodNames } from '../methods.ts';
import { allArms, contrasts, filterConcept, measure } from './comparisons.ts';
import { confirmed, gates, type Evidence } from './gates.ts';
import {
  arms,
  blinded,
  check,
  domains,
  focus,
  group,
  read,
  sampleComplete,
  type Item,
  type Prediction,
  type Traces,
} from './protocol.ts';
import { reconcile, type Final, type Review } from './review.ts';

function summarize(rows: Item[], predictions: Prediction[], review?: Final, traces?: Traces[]) {
  const runs = measure(rows, predictions, review, traces);
  const results = allArms((arm) => runs[arm].result);
  const details = allArms((arm) => runs[arm].details);
  const subgroups = Object.fromEntries(
    focus.map((id) => {
      const positives = rows.filter((r) => r.expected.some((n) => n.conceptId === id));
      const positiveClusters = group(positives, (r) => r.cluster).size;
      const count = positives.reduce((sum, r) => sum + r.expected.filter((n) => n.conceptId === id).length, 0);
      const scores = allArms((arm) => results[arm].byConcept[id]);
      return [
        id,
        {
          count,
          positiveClusters,
          positiveSources: group(positives, (r) => r.source ?? r.cluster).size,
          sufficient: count >= 20 && positiveClusters >= 10,
          paired: contrasts(rows, filterConcept(rows, details, id), scores, !!review),
        },
      ] as const;
    }),
  );
  return {
    rows: rows.length,
    clusters: group(rows, (r) => r.cluster).size,
    results,
    focus: subgroups,
    absent: Object.entries(results.A.byConcept)
      .filter(([, g]) => !g.tp && !g.fn)
      .map(([id]) => id),
    paired: contrasts(rows, details, results, !!review),
    fallback: predictions.filter((p) => p.fallback).map((p) => [p.id, p.fallback]),
  };
}
export type Sets = Record<string, ReturnType<typeof summarize>>;

function evaluate(rows: Item[], predictions: Prediction[], review?: Final, traces?: Traces[]) {
  const sets: Sets = {};
  for (const name of ['cases', 'passages', ...domains]) {
    const indices = rows.flatMap(({ domain }, i) =>
      (name === 'cases' ? !domain : name === 'passages' ? !!domain : domain === name) ? [i] : [],
    );
    if (indices.length)
      sets[name] = summarize(
        indices.map((i) => rows[i]),
        indices.map((i) => predictions[i]),
        review,
        traces && indices.map((i) => traces[i]),
      );
  }
  return sets;
}

export function report(rows: Item[], predictions: Prediction[], review?: Review, traces?: Traces[], proof?: Evidence) {
  check(rows, predictions, traces);
  const bank = blinded(rows, predictions);
  const final = review === undefined ? undefined : reconcile(bank, review);
  const before = evaluate(rows, predictions, undefined, traces);
  const sets = final ? evaluate(rows, predictions, final, traces) : before;
  const complete = sampleComplete(rows);
  const verified = !!final && complete && confirmed(rows, predictions, proof);
  return {
    methods: methodNames(arms),
    seed,
    draws,
    sampleComplete: complete,
    confirmed: verified,
    reviewed: !!final,
    reviewCount: bank.length,
    pending: final ? 0 : bank.length,
    initialAgreement: final?.initialAgreement ?? null,
    disputes: final?.disputes ?? null,
    before: final ? before : undefined,
    sets,
    decision: verified ? gates(sets) : null,
  };
}

if (import.meta.main) {
  const [answers, predictions, decisions, traces, evidence] = process.argv.slice(2);
  assert(
    answers && predictions && process.argv.length <= 7,
    'Expected answers predictions [decisions|-] [traces|-] [evidence]',
  );
  const optional = (path?: string) => (path && path !== '-' ? read(path) : undefined);
  console.log(
    JSON.stringify(
      report(read(answers), read(predictions), optional(decisions), optional(traces), optional(evidence)),
      null,
      2,
    ),
  );
}
