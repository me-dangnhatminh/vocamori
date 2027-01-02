import { readFileSync } from 'node:fs';
import { concepts, type Note } from '../../src/index.ts';
import assert from 'node:assert/strict';
export type Count = { tp: number; fp: number; fn: number };

export const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
export const location = (note: Pick<Note, 'conceptId' | 'spans'>) =>
  JSON.stringify([note.conceptId, note.spans.map((s) => [s.start, s.end])]);

export function group<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(item);
  }
  return groups;
}

export function pairs(
  rows: { pair?: string; target?: string; relation?: string }[],
  details: Pick<Count, 'fp' | 'fn'>[],
) {
  const cases = rows.flatMap((row, i) => (row.pair ? [{ ...row, ok: !details[i].fp && !details[i].fn }] : []));
  const outcomes = [...group(cases, (r) => r.pair!).values()].map((pair) => ({
    pair: pair[0].pair,
    target: pair[0].target,
    relation: pair[0].relation,
    ok: pair.every((x) => x.ok),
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

// A split is always applied to the same positions in inputs, predictions and traces.
export function evaluateSets<R extends { domain?: string }, P, T, Result>(
  rows: R[],
  predictions: P[],
  traces: T[] | undefined,
  domains: string[],
  summarize: (items: R[], outputs: P[], details?: T[]) => Result,
) {
  const sets: Record<string, Result> = {};
  for (const name of ['cases', 'passages', ...domains]) {
    const indices = rows.flatMap(({ domain }, i) =>
      (name === 'cases' ? !domain : name === 'passages' ? !!domain : domain === name) ? [i] : [],
    );
    if (indices.length)
      sets[name] = summarize(
        indices.map((i) => rows[i]),
        indices.map((i) => predictions[i]),
        traces && indices.map((i) => traces[i]),
      );
  }
  return sets;
}

// Only the two Clause reports accept sealed confirmation evidence.
export function runClauseReport<R, P, D, T, E>(
  report: (rows: R[], predictions: P[], review?: D, traces?: T[], proof?: E) => unknown,
) {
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
