import { arms, group, type Arm } from './protocol.ts';

export const seed = 20270102;
export const draws = 10_000;
export const comparisons = [
  ['R', 'A'],
  ['S', 'C'],
  ['S', 'R'],
  ['S', 'A'],
] as const;
type Count = { tp: number; fp: number; fn: number };
export type Sample = {
  stratum: string;
  cluster: string;
  counts: Record<Arm, Count>;
  shared: { n: number; net: number }[];
};

function ci(values: number[]) {
  values.sort((a, b) => a - b);
  return {
    valid: values.length,
    low: values[Math.floor(values.length * 0.025)] ?? null,
    high: values[Math.ceil(values.length * 0.975) - 1] ?? null,
  };
}

// Keep each family/source intact, then draw the original number of clusters in each stratum.
// A single accumulation per draw supplies every arm and every contrast.
export function intervals(samples: Sample[], reviewed: boolean) {
  const empty = () => ({
    arms: arms.map(() => ({ tp: 0, fp: 0, fn: 0 })),
    shared: comparisons.map(() => ({ n: 0, net: 0 })),
  });
  function add(sum: ReturnType<typeof empty>, row: ReturnType<typeof empty>) {
    for (let i = 0; i < arms.length; i++) {
      sum.arms[i].tp += row.arms[i].tp;
      sum.arms[i].fp += row.arms[i].fp;
      sum.arms[i].fn += row.arms[i].fn;
    }
    for (let j = 0; j < comparisons.length; j++) {
      sum.shared[j].net += row.shared[j].net;
      sum.shared[j].n += row.shared[j].n;
    }
  }
  const strata = [...group(samples, (x) => x.stratum).values()].map((rows) =>
    [...group(rows, (x) => x.cluster).values()].map((cluster) => {
      const sum = empty();
      for (const row of cluster) add(sum, { arms: arms.map((a) => row.counts[a]), shared: row.shared });
      return sum;
    }),
  );
  const values = comparisons.map(() => ({
    precision: [] as number[],
    recall: [] as number[],
    meaning: [] as number[],
  }));
  const indices = comparisons.map(([a, b]) => [arms.indexOf(a), arms.indexOf(b)]);
  let state = seed;
  for (let draw = 0; draw < draws; draw++) {
    const sum = empty();
    for (const groups of strata) {
      for (let i = 0; i < groups.length; i++) {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        add(sum, groups[Math.floor((state / 2 ** 32) * groups.length)]);
      }
    }
    for (const [i, [x, y]] of indices.entries()) {
      const a = sum.arms[x],
        b = sum.arms[y];
      const precision = a.tp / (a.tp + a.fp) - b.tp / (b.tp + b.fp);
      const recall = a.tp / (a.tp + a.fn) - b.tp / (b.tp + b.fn);
      if (Number.isFinite(precision)) values[i].precision.push(precision);
      if (Number.isFinite(recall)) values[i].recall.push(recall);
      if (reviewed && sum.shared[i].n) values[i].meaning.push(sum.shared[i].net / sum.shared[i].n);
    }
  }
  return values.map((v) => ({
    clusters: strata.flat().length,
    strata: strata.length,
    precision: ci(v.precision),
    recall: ci(v.recall),
    meaning: reviewed ? ci(v.meaning) : null,
  }));
}
