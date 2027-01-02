import { clauseVariants as variants } from '../../shared/methods.ts';
import { group } from '../../shared/evaluation.ts';
import assert from 'node:assert/strict';
import { concepts, type Span } from '../../../src/index.ts';
import * as base from '../../contextual/evaluation/protocol.ts';
import type { Prediction } from '../infer.ts';

export { domains, reviewKey } from '../../contextual/evaluation/protocol.ts';
export type { Prediction };
export const arms = variants;
export type Arm = (typeof arms)[number];
export type Item = Omit<base.Item, 'expected'> & {
  expected: (base.Label & { trigger?: Span; sense?: string })[];
  source?: string;
  lengthClass?: 'short' | 'embedded';
  exclude?: string;
};
export type Trace = base.Trace & { failure?: 'role' | 'abstention' | 'span' };
export type Traces = base.Traces & { L: Trace[]; Y: Trace[] };
export const focus = ['purpose', 'present-perfect'] as const;

// Validate the extra pair through the same frozen protocol as R and S.
export function project({ id, A, C, L, Y, fallback }: Prediction): base.Prediction {
  return { id, A, C, R: L, S: Y, ...(fallback?.Y ? { fallback: { S: fallback.Y } } : {}) };
}

export function check(rows: Item[], predictions: Prediction[], traces?: Traces[]) {
  assert(Array.isArray(predictions), 'Missing predictions');
  const controls = predictions.map(({ fallback, ...rest }) => {
    if (fallback === undefined) return rest;
    assert(fallback && typeof fallback === 'object' && !Array.isArray(fallback));
    const { Y, ...other } = fallback;
    if ('Y' in fallback) assert(typeof Y === 'string' && Y.trim(), rest.id);
    return { ...rest, fallback: other };
  });
  base.check(rows, controls, traces);
  function visible(list: Trace[]) {
    assert(Array.isArray(list));
    return list.map((t) => {
      if (t.failure !== undefined) {
        assert(['role', 'abstention', 'span'].includes(t.failure) && !t.spans.length && t.explanation === null);
        if (t.failure === 'span') {
          assert(typeof t.sense === 'string' && t.sense.trim());
          // A selected sense with no safe span emitted no reader note.
          return { ...t, sense: null };
        }
        assert.equal(t.sense, null);
      }
      return t;
    });
  }
  base.check(
    rows,
    predictions.map(project),
    traces?.map(({ id, L, Y }) => ({ id, R: visible(L), S: visible(Y) })),
  );
}

export function blinded(rows: Item[], predictions: Prediction[]) {
  return base.blinded(
    rows,
    predictions.map((p) => ({
      id: p.id,
      A: arms.flatMap((arm) => p[arm]),
      C: [],
      R: [],
      S: [],
    })),
  );
}

export function sampleComplete(rows: Item[]) {
  return (
    rows.length === 840 &&
    concepts.every((target) => {
      const family = rows.filter((r) => r.target === target);
      const size = (relation: string) => family.filter((r) => r.relation === relation).length;
      return size('flip') === 20 && size('positive') === 10 && size('negative') === 10;
    }) &&
    base.domains.every((domain) => {
      const sources = group(
        rows.filter((r) => r.domain === domain),
        (r) => r.source ?? r.cluster,
      );
      return (
        sources.size === 40 &&
        [...sources.values()].every((s) => s.length === 3 && s.every((r) => r.cluster === s[0].cluster))
      );
    })
  );
}
