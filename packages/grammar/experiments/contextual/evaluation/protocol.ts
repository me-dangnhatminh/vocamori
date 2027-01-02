import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { validate } from '../../../scripts/score.ts';
import { normalize, type Note } from '../../../src/index.ts';

import type { Prediction } from '../infer.ts';
import type { Trace as EngineTrace } from '../engine/index.ts';

export type { Prediction };
export { read } from '../../pattern/evaluation/report.ts';

export const arms = ['A', 'C', 'R', 'S'] as const;
export type Arm = (typeof arms)[number];
export type Label = Pick<Note, 'conceptId' | 'spans'> & { required?: string; avoid?: string };
export type Item = {
  id: string;
  text: string;
  expected: Label[];
  cluster: string;
  target?: string;
  domain?: string;
  pair?: string;
  relation?: 'flip' | 'positive' | 'negative';
  intent?: string;
};
export type Trace = Pick<EngineTrace, 'conceptId' | 'trigger' | 'sense' | 'spans' | 'explanation'>;
export type Traces = { id: string; R: Trace[]; S: Trace[] };
export const domains = ['prose', 'subtitles', 'technical'];
export const location = (note: Label) => JSON.stringify([note.conceptId, note.spans.map((s) => [s.start, s.end])]);
const present = (s: unknown) => typeof s === 'string' && !!s.trim();

export function group<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(item);
  }
  return groups;
}

export function check(rows: Item[], predictions: Prediction[], traces?: Traces[]) {
  validate(rows);
  assert(Array.isArray(predictions) && rows.length === predictions.length, 'Missing predictions');
  if (traces !== undefined) assert(Array.isArray(traces) && rows.length === traces.length, 'Missing traces');
  for (const [i, row] of rows.entries()) {
    const { id, text, expected, domain, cluster, target } = row;
    const p = predictions[i];
    assert.equal(p.id, id, 'Predictions must be complete and in order');
    assert.equal(text, normalize(text), id);
    assert(present(cluster), id);
    assert.equal(new Set(expected.map(location)).size, expected.length, 'Duplicate answer ' + id);
    for (const label of expected) {
      assert(
        [label.required, label.avoid].every((v) => v === undefined || typeof v === 'string'),
        id,
      );
    }
    if (domain !== undefined) assert(domains.includes(domain) && !target && !row.pair, id);
    else assert(target && present(row.pair) && present(row.intent), 'Missing pair metadata ' + id);
    for (const arm of arms) {
      validate([{ id, text, expected: p[arm] }]);
      for (const note of p[arm]) assert(present(note.pattern) && present(note.explanation), id);
    }
    if (p.fallback !== undefined) {
      assert(p.fallback && typeof p.fallback === 'object' && !Array.isArray(p.fallback), id);
      for (const [arm, reason] of Object.entries(p.fallback))
        assert((arm === 'C' || arm === 'S') && present(reason), id);
    }
    if (traces) {
      assert.equal(traces[i].id, id, 'Traces must be complete and in order');
      for (const arm of ['R', 'S'] as const) {
        const list: Trace[] = traces[i][arm];
        assert(Array.isArray(list), id);
        validate([{ id, text, expected: list.map((t) => ({ conceptId: t.conceptId, spans: [t.trigger] })) }]);
        for (const t of list) assert(t.sense === null || present(t.sense), id);
        const key = (t: Trace | Note) => JSON.stringify([location(t), t.explanation]);
        assert.deepEqual(
          list
            .filter((t) => t.sense !== null)
            .map(key)
            .sort(),
          p[arm].map(key).sort(),
          'Trace mismatch ' + id,
        );
      }
    }
  }
  for (const [pair, items] of group(
    rows.filter((r) => !r.domain),
    (r) => r.pair!,
  )) {
    assert.equal(items.length, 2, 'Incomplete pair ' + pair);
    const [a, b] = items;
    assert(a.cluster === b.cluster && a.relation === b.relation && a.target === b.target, 'Inconsistent pair ' + pair);
    const positives = items.filter((r) => r.expected.some((x) => x.conceptId === a.target)).length;
    assert.equal(a.relation, ['negative', 'flip', 'positive'][positives], 'Invalid relation ' + pair);
  }
}

export const reviewKey = (text: string, n: Note) =>
  createHash('sha256')
    .update(JSON.stringify([text, location(n), n.pattern, n.explanation]))
    .digest('hex')
    .slice(0, 20);

export function blinded(rows: Item[], predictions: Prediction[]) {
  const bank = new Map<string, { key: string; text: string; note: Note; criteria: string }>();
  for (const [i, { text, expected }] of rows.entries()) {
    for (const arm of arms) {
      for (const n of predictions[i][arm]) {
        const { conceptId, pattern, explanation } = n;
        const spans = n.spans.map(({ start, end }) => ({ start, end }));
        const key = reviewKey(text, n);
        const reference = expected.find((label) => location(label) === location(n));
        const criteria = [
          reference?.required && 'Ý cần có · ' + reference.required,
          reference?.avoid && 'Cách hiểu cần tránh · ' + reference.avoid,
        ]
          .filter(Boolean)
          .join('\n');
        if (bank.has(key)) assert.equal(bank.get(key)!.criteria, criteria, 'Conflicting review criteria');
        bank.set(key, { key, text, note: { conceptId, pattern, explanation, spans }, criteria });
      }
    }
  }
  return [...bank.values()].sort((a, b) => a.key.localeCompare(b.key));
}
