// Codes remain stable in saved predictions, paired comparisons and review inputs.
export const methods = {
  A: 'pattern',
  B: 'pattern-pos',
  C: 'pattern-syntax',
  R: 'contextual',
  S: 'contextual-syntax',
  L: 'clause',
  Y: 'clause-syntax',
} as const;

export const patternVariants = ['A', 'B', 'C'] as const;
export const contextualVariants = ['A', 'C', 'R', 'S'] as const;
export const clauseVariants = ['A', 'C', 'R', 'S', 'L', 'Y'] as const;

export function methodNames(codes: readonly (keyof typeof methods)[]) {
  return Object.fromEntries(codes.map((code) => [code, methods[code]]));
}
