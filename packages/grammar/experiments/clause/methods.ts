import { methods as baselines } from '../methods.ts';
import { namedControls } from '../replay.ts';

export const methods = { ...baselines, L: 'clause', Y: 'clause-syntax' } as const;
export const variants = ['A', 'C', 'R', 'S', 'L', 'Y'] as const;
export type Variant = (typeof variants)[number];

export function methodNames(codes: readonly Variant[] = variants) {
  return Object.fromEntries(codes.map((code) => [code, methods[code]]));
}
export function methodControls(arms: readonly Variant[]) {
  return namedControls(methodNames(arms));
}
