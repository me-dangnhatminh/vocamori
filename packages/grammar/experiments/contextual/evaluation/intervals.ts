import { arms, type Arm } from './protocol.ts';

import type { Count } from '../../shared/evaluation.ts';
import { bootstrap, contrastMetrics } from '../../shared/bootstrap.ts';
export const comparisons = [
  ['R', 'A'],
  ['S', 'C'],
  ['S', 'R'],
  ['S', 'A'],
] as const;
export type Sample = {
  stratum: string;
  cluster: string;
  counts: Record<Arm, Count>;
  shared: { n: number; net: number }[];
};

export function intervals(samples: Sample[], reviewed: boolean) {
  const items = samples.map(({ cluster, stratum, counts, shared }) => ({
    cluster,
    stratum,
    counts: [
      ...arms.flatMap((arm) => [counts[arm].tp, counts[arm].fp, counts[arm].fn]),
      ...shared.flatMap(({ net, n }) => [net, n]),
    ],
  }));
  const { clusters, strata, ci } = bootstrap(items, contrastMetrics(arms, comparisons, reviewed));
  return comparisons.map((_, i) => ({
    clusters,
    strata,
    precision: ci[i * 3],
    recall: ci[i * 3 + 1],
    meaning: reviewed ? ci[i * 3 + 2] : null,
  }));
}
