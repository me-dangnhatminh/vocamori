import { draws, seed } from '../../shared/bootstrap.ts';
import { evaluateSets, pairs, group, read } from '../../shared/evaluation.ts';
import { methodNames, methods } from '../../shared/methods.ts';
import assert from 'node:assert/strict';
import { concepts } from '../../../src/index.ts';
import { analyze, change, transitions } from './diagnostics.ts';
import { comparisons, intervals } from './intervals.ts';
import { arms, blinded, check, domains, type Arm, type Item, type Prediction, type Traces } from './protocol.ts';
import { reconcile, type Decisions, type Review } from './review.ts';

function allArms<T>(fn: (arm: Arm) => T) {
  return { A: fn('A'), C: fn('C'), R: fn('R'), S: fn('S') };
}

function summarize(rows: Item[], predictions: Prediction[], decisions?: Decisions, traces?: Traces[]) {
  const runs = allArms((arm) => analyze(rows, predictions, arm, decisions, traces));
  const results = allArms((arm) => ({
    ...runs[arm].summary,
    pairs: rows[0].domain ? null : pairs(rows, runs[arm].details),
  }));
  const changes = comparisons.map(([a, b]) => runs[a].details.map((d, i) => change(d, runs[b].details[i])));
  const samples = rows.map((r, i) => ({
    stratum: r.domain ?? r.target!,
    cluster: r.cluster,
    counts: allArms((arm) => runs[arm].details[i]),
    shared: changes.map((c) => c[i].shared),
  }));
  const limits = intervals(samples, !!decisions);
  const paired = Object.fromEntries(
    comparisons.map(([a, b], i) => {
      function delta(k: 'precision' | 'recall') {
        const x = results[a][k],
          y = results[b][k];
        return x === null || y === null ? null : x - y;
      }
      return [
        a + '-' + b,
        {
          ...transitions(changes[i], !!decisions),
          delta: { precision: delta('precision'), recall: delta('recall') },
          ci95: limits[i],
          meaningImproved: limits[i].meaning?.low == null ? null : limits[i].meaning.low > 0,
        },
      ];
    }),
  );
  const absent = concepts.filter((k) => !rows.some((r) => r.expected.some((n) => n.conceptId === k)));
  return {
    rows: rows.length,
    absent,
    results,
    paired,
    fallback: predictions.filter((p) => p.fallback).map((p) => [p.id, p.fallback]),
  };
}

type Sets = Record<string, ReturnType<typeof summarize>>;
function evaluate(rows: Item[], predictions: Prediction[], decisions?: Decisions, traces?: Traces[]) {
  return evaluateSets(rows, predictions, traces, domains, (items, outputs, details) =>
    summarize(items, outputs, decisions, details),
  );
}

function complete(rows: Item[]) {
  return (
    concepts.every((target) => {
      const family = rows.filter((r) => r.target === target);
      const size = (relation: string) => family.filter((r) => r.relation === relation).length;
      return size('flip') === 20 && size('positive') === 10 && size('negative') === 10;
    }) &&
    domains.every((domain) => {
      const sources = group(
        rows.filter((r) => r.domain === domain),
        (r) => r.cluster,
      );
      return sources.size === 20 && [...sources.values()].every((s) => s.length === 3);
    })
  );
}

function gates({ cases, passages }: Sets) {
  const sets = [cases, passages];
  function eligible(arm: 'R' | 'S') {
    return (
      sets.every(({ results }) => {
        const result = results[arm];
        return (
          (result.precision ?? 0) >= 0.95 &&
          (result.recall ?? 0) >= 0.7 &&
          result.reversed === 0 &&
          result.recall !== null &&
          results.A.recall !== null &&
          result.recall + 0.02 >= results.A.recall
        );
      }) && Object.values(cases.results[arm].byConcept).every((g) => g.hits >= 14 && !g.falseAlarms)
    );
  }
  function gain(key: string) {
    const natural = passages.paired[key];
    const improved = (metric: 'recall' | 'precision', threshold: number) => {
      const other = metric === 'recall' ? 'precision' : 'recall';
      return (
        (natural.delta[metric] ?? -1) >= threshold - 1e-12 &&
        (natural.ci95[metric].low ?? 0) > 0 &&
        sets.every((set) => (set.paired[key].delta[other] ?? -1) >= -0.02 - 1e-12)
      );
    };
    return (
      sets.every((set) => set.paired[key].newReversals === 0) &&
      (improved('precision', 0.02) || improved('recall', 0.05))
    );
  }
  const R = eligible('R'),
    S = eligible('S');
  const ra = gain('R-A'),
    sr = gain('S-R'),
    sa = gain('S-A');
  const chooseR = R && ra;
  return {
    eligible: { R, S },
    gain: { 'R-A': ra, 'S-R': sr, 'S-A': sa, 'S-C': gain('S-C') },
    selected: S && sr && (chooseR || sa) ? methods.S : chooseR ? methods.R : methods.A,
  };
}

export function report(rows: Item[], predictions: Prediction[], review?: Review, traces?: Traces[]) {
  check(rows, predictions, traces);
  const keys = blinded(rows, predictions).map((r) => r.key);
  const final = review === undefined ? undefined : reconcile(keys, review);
  const before = evaluate(rows, predictions, undefined, traces);
  const sets = final ? evaluate(rows, predictions, final.merged, traces) : before;
  const sampleComplete = complete(rows);
  return {
    methods: methodNames(arms),
    seed,
    draws,
    sampleComplete,
    reviewed: !!final,
    reviewCount: keys.length,
    pending: final ? 0 : keys.length,
    initialAgreement: final?.initialAgreement ?? null,
    disputes: final?.disputes ?? null,
    before: final ? before : undefined,
    sets,
    decision: final && sampleComplete ? gates(sets) : null,
  };
}

if (import.meta.main) {
  const [answers, predictions, decisions, traces] = process.argv.slice(2);
  assert(answers && predictions && process.argv.length <= 6, 'Expected answers predictions [decisions|-] [traces]');
  const review = decisions && decisions !== '-' ? read(decisions) : undefined;
  console.log(
    JSON.stringify(report(read(answers), read(predictions), review, traces ? read(traces) : undefined), null, 2),
  );
}
