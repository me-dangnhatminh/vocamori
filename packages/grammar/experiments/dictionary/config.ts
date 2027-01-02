import type { Note } from '../../src/index.ts';

export const methods = ['A', 'R', 'M', 'DM'] as const;
const suffix = { base: '', full: '+', verbs: ':VB' } as const;
export type Method = (typeof methods)[number];
export type Mode = keyof typeof suffix;
export type Key = `${Method}${(typeof suffix)[Mode]}`;
export type Prediction = { id: string; notes: Record<Key, Note[]> };

// The order of the configurations is part of the saved predictions and benchmark.
export const suffixes = Object.values(suffix);
export const supplements = suffixes.filter((tail) => tail !== '');
export const configs = (Object.keys(suffix) as Mode[]).flatMap((mode) =>
  methods.map((method) => ({ method, mode, key: `${method}${suffix[mode]}` as const })),
);

export function configurations<T>(fn: (key: Key) => T) {
  return Object.fromEntries(configs.map(({ key }) => [key, fn(key)])) as Record<Key, T>;
}
