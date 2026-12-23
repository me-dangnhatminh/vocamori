import {
  analyzeSourceText as basicAnalysis,
  deriveLemmaCandidates as candidates,
  type LookupHints,
} from '@vocamori/shared';
import { irregular, notes, silentE, stop } from './morphology-data.ts';

const lookupHints: LookupHints = { irregular, silentE: new Set(silentE) };
const stopWords = new Set<string>(stop);

export function deriveLemmaCandidates(word: string) {
  return candidates(word, lookupHints);
}
export function analyzeSourceText(text: string) {
  const analysis = basicAnalysis(text, stopWords);
  const { wordCount, sentenceCount, estimatedLevel } = analysis;
  const grammarPatterns: Array<{ pattern: string; explanation: string }> = [];
  if (/\bthere\s+(?:is|are|was|were)\b/i.test(text)) {
    grammarPatterns.push({ ...notes.existential });
  }
  if (/\b(?:have|has|had)\s+\w+(?:ed|en)\b/i.test(text)) {
    grammarPatterns.push({ ...notes.perfect });
  }
  if (/\b(?:although|however|despite|while|whereas|yet)\b/i.test(text)) {
    grammarPatterns.push({ ...notes.contrast });
  }
  if (/\b(?:in the way|the way that|how)\b/i.test(text)) {
    grammarPatterns.push({ ...notes.manner });
  }
  if (!grammarPatterns.length && wordCount > 3) {
    const note = sentenceCount > 1 ? notes.multi : notes.single;
    grammarPatterns.push({
      pattern: note.pattern,
      explanation: note.explanation
        .replace('{words}', String(wordCount))
        .replace('{sentences}', String(sentenceCount || 1))
        .replace('{level}', estimatedLevel),
    });
  }

  return { ...analysis, grammarPatterns };
}
