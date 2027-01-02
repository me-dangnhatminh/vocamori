import type { Item } from '../clause-competition/evaluation/protocol.ts';
import { change, transitions, type analyze } from '../contextual/evaluation/diagnostics.ts';
import { bootstrap } from '../shared/bootstrap.ts';
import { configs, configurations, methods, supplements, type Key } from './config.ts';

export type Run = ReturnType<typeof analyze>;
export type Pair = { first: number; focus: boolean; passed: Record<Key, boolean> };

// Two positive/negative terms let the same sample estimate both a difference and
// (DM+ - M+) - (DM - M). No marginal intervals are subtracted from one another.
type Contrast = { name: string; after: Key; before: Key; subtract?: [Key, Key] };
function comparisons(): Contrast[] {
  const list: Contrast[] = [];
  function add(a: Key, b: Key) {
    list.push({ name: a + ' vs ' + b, after: a, before: b });
  }
  for (const tail of supplements) {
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

export function compare(rows: Item[], runs: Record<Key, Run>, pairs: Pair[]) {
  // Each pair shares a cluster. Count it once at its first row.
  const first = new Map(pairs.map((pair) => [pair.first, pair]));
  const items = rows.map(({ domain, target, cluster }, i) => {
    const pair = first.get(i);
    const counts = [Number(!!pair), Number(!!pair?.focus)];
    for (const { key } of configs) {
      const { tp, fp, fn } = runs[key].details[i];
      const passed = Number(!!pair?.passed[key]);
      counts.push(tp, fp, fn, passed, pair?.focus ? passed : 0);
    }
    return { stratum: domain ?? target!, cluster, counts };
  });

  const tests = [...contrasts, interaction];
  function deltas(counts: number[]) {
    const [allPairs, focusedPairs] = counts;
    let offset = 2;
    const rates = configurations(() => {
      const [tp, fp, fn, passed, focused] = counts.slice(offset, offset + 5);
      offset += 5;
      return [tp / (tp + fp), tp / (tp + fn), passed / allPairs, focused / focusedPairs];
    });
    const values = [];
    for (const { after, before, subtract } of tests) {
      for (let i = 0; i < metrics.length; i++) {
        const correction = subtract ? rates[subtract[0]][i] - rates[subtract[1]][i] : 0;
        values.push(rates[after][i] - rates[before][i] - correction);
      }
    }
    return values;
  }

  const total = items.reduce((sum, { counts }) => counts.map((n, i) => n + (sum[i] ?? 0)), [] as number[]);
  const values = deltas(total);
  const { clusters, strata, ci } = bootstrap(items, deltas);
  function estimate(j: number) {
    const offset = j * metrics.length;
    const delta = Object.fromEntries(
      metrics.map((name, i) => {
        const value = values[offset + i];
        return [name, Number.isFinite(value) ? value : null];
      }),
    );
    const [precision, recall, pairs, focus] = ci.slice(offset, offset + metrics.length);
    return { delta, ci95: { clusters, strata, precision, recall, pairs, focus } };
  }
  const results = contrasts.map(({ name, after, before }, j) => {
    const changes = runs[after].details.map((d, i) => change(d, runs[before].details[i]));
    return [name, { ...transitions(changes, false), ...estimate(j) }] as const;
  });
  return { comparisons: Object.fromEntries(results), interaction: estimate(contrasts.length) };
}
