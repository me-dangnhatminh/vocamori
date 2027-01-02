import assert from 'node:assert/strict';
import { concepts, type Span } from '../../../src/index.ts';
import { boundaries } from '../../contextual/evaluation/diagnostics.ts';
import { families } from '../engine/candidates.ts';
import { methods } from '../methods.ts';
import { all, contrasts, draws, measure, pairs, seed, type Runs } from './statistics.ts';
import {
  blinded,
  check,
  domains,
  group,
  location,
  read,
  sampleComplete,
  type Item,
  type Prediction,
  type TraceRow,
} from './protocol.ts';
import { reconcile, type Review, type Final } from './review.ts';
import { gates } from './gates.ts';
import { confirmed, type Evidence } from '../confirmation.ts';

const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;
function diagnostics(rows: Item[], details: Runs['DM'], trace: TraceRow[], arm: 'D' | 'DM') {
  const misses = { notEvaluated: 0, noCandidate: 0, abstention: 0, role: 0, span: 0 };
  let excluded = 0,
    abstained = 0,
    selected = 0;
  for (const [i, row] of rows.entries()) {
    const choices = trace[i][arm];
    for (const c of choices) {
      if (c.selected === null) abstained++;
      else if (c.readings.find((r) => r.sense === c.selected)?.conceptId) selected++;
      else excluded++;
    }
    const { shared, notes } = details[i];
    const missing = row.expected.filter((n) => !shared.some((x) => x.answer === n));
    const shifted = boundaries(
      missing,
      notes.filter((n) => !shared.some((x) => location(x.answer) === location(n))),
    );
    for (const [j, label] of missing.entries()) {
      if (shifted.has(j)) continue;
      const family = families.get(label.conceptId);
      if (!family || family === 'turn') {
        misses.notEvaluated++;
        continue;
      }
      const cue = choices.find(
        (c) =>
          c.cue.family === family &&
          (label.trigger
            ? overlaps(label.trigger, c.cue.trigger) ||
              (family === 'used' && label.spans.some((s) => overlaps(s, c.cue.trigger)))
            : label.spans.some((s) => overlaps(s, c.cue.trigger))),
      );
      if (!cue) misses.noCandidate++;
      else if (cue.spanError) misses.span++;
      else if (cue.selected === null) misses.abstention++;
      else misses.role++;
    }
  }
  return { excluded, abstained, selected, misses };
}

function subset(
  rows: Item[],
  runs: Runs,
  include: (i: number, n: { conceptId: string; spans: Span[] }) => boolean,
  reviewed: boolean,
) {
  const details = all((a) =>
    runs[a].map((d, i) => {
      const notes = d.notes.filter((n) => include(i, n));
      const tp = notes.filter((n) => n.ok).length;
      return {
        ...d,
        notes,
        tp,
        fp: notes.length - tp,
        fn: rows[i].expected.filter((n) => include(i, n)).length - tp,
        shared: d.shared.filter((x) => include(i, x.answer)),
        reversed: d.reversed.filter((n) => include(i, n)),
      };
    }),
  );
  const results = all((a) => {
    const tp = details[a].reduce((s, x) => s + x.tp, 0),
      fp = details[a].reduce((s, x) => s + x.fp, 0),
      fn = details[a].reduce((s, x) => s + x.fn, 0);
    return { tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null };
  });
  return { results, paired: contrasts(rows, details, reviewed) };
}
function summarize(rows: Item[], predictions: Prediction[], review?: Final, traces?: TraceRow[]) {
  const measures = measure(rows, predictions, review);
  const details = all((a) => measures[a].details);
  const results = all((a) => ({
    ...measures[a].result,
    competition: traces && (a === 'D' || a === 'DM') ? diagnostics(rows, details[a], traces, a) : null,
  }));
  const paired = contrasts(rows, details, !!review);
  const interaction = (metric: 'precision' | 'recall') => {
    const withMorph = paired['DM-M'].delta[metric],
      without = paired['D-L'].delta[metric];
    return withMorph === null || without === null ? null : withMorph - without;
  };
  const support = Object.fromEntries(
    concepts.map((id) => {
      const pos = rows.filter((r) => r.expected.some((n) => n.conceptId === id));
      const labels = pos.reduce((s, r) => s + r.expected.filter((n) => n.conceptId === id).length, 0);
      const clusters = group(pos, (r) => r.cluster).size;
      return [id, { labels, clusters, sufficient: labels >= 20 && clusters >= 10 }];
    }),
  );
  // A target can be outside the teaching span. Attribute both matches and
  // false alarms to the prelabelled construction, never an overlapping noun.
  const lexicalSubset = (key: 'unknown' | 'known' | 'inflected', conceptId?: string) =>
    rows.every((r) => Array.isArray(r.lexical))
      ? subset(
          rows,
          details,
          (i, n) =>
            (!conceptId || conceptId === n.conceptId) &&
            rows[i].lexical!.some(
              (x) =>
                (key === 'unknown' ? !x.known : x[key]) &&
                x.conceptId === n.conceptId &&
                n.spans.some((s) => overlaps(s, x.trigger)),
            ),
          !!review,
        )
      : null;
  const regression = rows[0].domain
    ? Object.fromEntries(
        ['purpose', 'present-perfect'].map((id) => [id, subset(rows, details, (_, n) => n.conceptId === id, !!review)]),
      )
    : null;
  return {
    rows: rows.length,
    clusters: group(rows, (r) => r.cluster).size,
    results,
    paired,
    support,
    lexical: lexicalSubset('unknown'),
    unknownByConcept: rows.every((r) => Array.isArray(r.lexical))
      ? Object.fromEntries(
          [...families.keys()].map((id) => [
            id,
            rows.some((r) => r.lexical!.some((x) => x.conceptId === id && !x.known))
              ? lexicalSubset('unknown', id)
              : null,
          ]),
        )
      : null,
    known: lexicalSubset('known'),
    inflected: lexicalSubset('inflected'),
    regression,
    interaction: { precision: interaction('precision'), recall: interaction('recall') },
    pairs: rows[0].domain ? null : pairs(rows, details, !!review),
  };
}
export type Sets = Record<string, ReturnType<typeof summarize>>;
function evaluate(rows: Item[], predictions: Prediction[], review?: Final, traces?: TraceRow[]) {
  const sets: Sets = {};
  for (const name of ['cases', 'passages', ...domains]) {
    const indices = rows.flatMap((r, i) =>
      (name === 'cases' ? !r.domain : name === 'passages' ? !!r.domain : r.domain === name) ? [i] : [],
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
export function report(
  rows: Item[],
  predictions: Prediction[],
  review?: Review,
  traces?: TraceRow[],
  proof?: Evidence,
) {
  check(rows, predictions, traces);
  const bank = blinded(rows, predictions);
  const final = review && reconcile(bank, review);
  const sets = evaluate(rows, predictions, final, traces);
  const complete = sampleComplete(rows);
  const verified = !!final && complete && !!traces && confirmed(rows, predictions, review!, traces, proof);
  return {
    methods,
    seed,
    draws,
    sampleComplete: complete,
    confirmed: verified,
    reviewed: !!final,
    reviewCount: bank.length,
    pending: final ? 0 : bank.length,
    initialAgreement: final?.initialAgreement ?? null,
    disputes: final?.disputes ?? null,
    before: final ? evaluate(rows, predictions, undefined, traces) : undefined,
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
