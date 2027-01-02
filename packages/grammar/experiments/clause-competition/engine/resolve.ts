import type { Choice, Cue, Reading } from './types.ts';

// Prefix each observation with its source. Suffixes, word lists and morphology
// can inform a relation, but cannot resolve a cue by themselves.
const relation = (detail: string) => /^(subject|auxiliary|predicate|complement|construction):\s*\S/.test(detail);

export function resolve(cue: Cue, readings: Reading[]): Choice {
  const ordered = [...readings].sort((a, b) => a.sense.localeCompare(b.sense));
  if (new Set(ordered.map((r) => r.sense)).size !== ordered.length)
    return {
      cue,
      readings: ordered.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      selected: null,
      reason: 'duplicate reading name',
    };
  const supported = ordered.filter((r) => r.support.some(relation));
  const plausible = supported.filter((r) => !r.against.some(relation));
  const winner = plausible.length === 1 ? plausible[0] : null;
  const reason = winner
    ? winner.support.filter(relation).join(', ')
    : supported.length
      ? 'conflicting grammatical relations'
      : 'insufficient grammatical evidence';
  return { cue, readings: ordered, selected: winner?.sense ?? null, reason };
}
