import { methods as baseline } from '../shared/methods.ts';

export const methods = {
  A: baseline.A,
  R: baseline.R,
  L: baseline.L,
  D: 'clause-competition',
  M: 'clause-morphology',
  DM: 'clause-competition-morphology',
} as const;
export type Method = keyof typeof methods;
export const variants = Object.keys(methods) as Method[];
export const focus = [
  'used-to',
  'be-used-to',
  'present-perfect',
  'present-perfect-continuous',
  'manner',
  'as-time',
  'contrast',
] as const;
