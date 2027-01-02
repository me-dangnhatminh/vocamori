import { group } from './evaluation.ts';

export const seed = 20270102;
export const draws = 10_000;

export function interval(values: number[]) {
  values.sort((x, y) => x - y);
  return {
    valid: values.length,
    low: values[Math.floor(values.length * 0.025)] ?? null,
    high: values[Math.ceil(values.length * 0.975) - 1] ?? null,
  };
}
// Resample complete clusters within each stratum. All contrasts share each draw.
// Input order fixes the sequence for the historical seed, including single-stratum runs.
export function bootstrap<T extends { cluster: string; stratum: string; counts: number[] }>(
  items: T[],
  metrics: (sum: number[]) => number[],
) {
  const width = items[0]?.counts.length ?? 0;
  const add = (a: number[], b: number[]) => {
    for (let i = 0; i < width; i++) a[i] += b[i];
    return a;
  };
  const zero = () => Array<number>(width).fill(0);
  const strata = [...group(items, (r) => r.stratum).values()].map((rs) =>
    [...group(rs, (r) => r.cluster).values()].map((cluster) => cluster.reduce((sum, r) => add(sum, r.counts), zero())),
  );
  const values = metrics(zero()).map(() => [] as number[]);
  let state = seed;
  for (let j = 0; j < draws; j++) {
    const sum = zero();
    for (const s of strata)
      for (let i = 0; i < s.length; i++) {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        add(sum, s[Math.floor((state / 2 ** 32) * s.length)]);
      }
    metrics(sum).forEach((v, i) => {
      if (Number.isFinite(v)) values[i].push(v);
    });
  }
  return { clusters: strata.flat().length, strata: strata.length, ci: values.map(interval) };
}

// Each arm contributes TP, FP, FN, followed by the net change and sample
// size on shared positions for each reviewed comparison.
export function pairedRates(sum: number[], after: number, before: number) {
  const a = after * 3,
    b = before * 3;
  return [
    sum[a] / (sum[a] + sum[a + 1]) - sum[b] / (sum[b] + sum[b + 1]),
    sum[a] / (sum[a] + sum[a + 2]) - sum[b] / (sum[b] + sum[b + 2]),
  ];
}

export function contrastMetrics<M extends string>(
  arms: readonly M[],
  comparisons: readonly (readonly [M, M])[],
  reviewed: boolean,
) {
  const indices = comparisons.map(([a, b]) => [arms.indexOf(a), arms.indexOf(b)]);
  return (sum: number[]) =>
    indices.flatMap(([a, b], j) => {
      const k = arms.length * 3 + j * 2;
      return [...pairedRates(sum, a, b), reviewed ? sum[k] / sum[k + 1] : NaN];
    });
}
