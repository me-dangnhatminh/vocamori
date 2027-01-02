// Codes remain stable in saved predictions, paired comparisons and review inputs.
export const methods = {
  A: 'pattern',
  B: 'pattern-pos',
  C: 'pattern-syntax',
  R: 'contextual',
  S: 'contextual-syntax',
} as const;

export function methodNames(codes: readonly (keyof typeof methods)[]) {
  return Object.fromEntries(codes.map((code) => [code, methods[code]]));
}
