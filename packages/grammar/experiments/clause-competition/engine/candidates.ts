import { byTrigger } from '../../contextual/engine/context.ts';
import type { Passage } from '../../shared/passage.ts';
import type { Cue, Family } from './types.ts';

export const families = new Map<string, Family>([
  ['used-to', 'used'],
  ['be-used-to', 'used'],
  ['present-perfect', 'perfect'],
  ['present-perfect-continuous', 'perfect'],
  ['manner', 'way'],
  ['as-time', 'as'],
  ['contrast', 'contrast'],
  ['turn-change', 'turn'],
]);

export function collect(p: Passage): Cue[] {
  const cues: Cue[] = [];
  for (const [sentence, tokens] of p.tokens.entries()) {
    for (const [i, { word, start, end }] of tokens.entries()) {
      for (const { conceptId } of byTrigger.get(word) ?? []) {
        // Both perfect readings share have. Both uses of "used to" share use(d),
        // including when an inverted subject separates be from used.
        if (conceptId === 'present-perfect-continuous' || conceptId === 'be-used-to') continue;
        const family = families.get(conceptId);
        if (!family || (family === 'way' && tokens[i + 1]?.word !== 'way')) continue;
        cues.push({ sentence, family, trigger: { start, end }, i });
      }
    }
  }
  return cues;
}
