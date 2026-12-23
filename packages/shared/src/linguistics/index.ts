/**
 * @vocamori/shared/linguistics — Morphology, English Lemmatization, CJK Segmentation & CEFR Text Analysis
 */

import type { TextAnalysisSummary } from '../types/index.ts';
import { escapeRegExp } from '../utils/index.ts';

import { CJK_CHAR, wordSegmenter } from './segments.ts';
export { CJK_CHAR, wordSegmenter, segmentCaptionTokens, type CaptionSegmentToken } from './segments.ts';
export * from './reading.ts';
export * from './dictionary.ts';
export * from './phrases.ts';
export * from './bilingual.ts';

import { lemmatizeEnglishWord } from './morphology.ts';
export * from './morphology.ts';

function matchingCjkCharacters(terms: readonly string[], text: string): Set<string> {
  const matched = new Set<string>();
  const remaining = new Set(terms.filter((word) => word.length === 1 && CJK_CHAR.test(word)));
  if (!remaining.size || !CJK_CHAR.test(text)) return matched;
  const segmenter = wordSegmenter(text);
  if (!segmenter) return matched;
  for (const { segment, isWordLike } of segmenter.segment(text)) {
    if (!isWordLike || !remaining.delete(segment)) continue;
    matched.add(segment);
    if (!remaining.size) break;
  }
  return matched;
}

/** Filter a list of saved vocabulary terms to those appearing in `text` (supports Latin boundaries, symbols like C++, and CJK segmentation). */
export function wordsOnPage(terms: readonly string[], text: string): string[] {
  if (!terms.length) return [];
  const cjkCharacters = matchingCjkCharacters(terms, text);
  let tokens: Set<string> | undefined;
  let lowerText: string | undefined;
  return terms.filter((word) => {
    if (CJK_CHAR.test(word)) {
      if (word.length === 1) return cjkCharacters.has(word);
      lowerText ??= text.toLocaleLowerCase();
      return lowerText.includes(word.toLocaleLowerCase());
    }
    if (/^[\p{L}\p{M}\p{N}_]+$/u.test(word)) {
      tokens ??= new Set((text.match(/[\p{L}\p{M}\p{N}_]+/gu) || []).map((token) => token.toLocaleLowerCase()));
      return tokens.has(word.toLocaleLowerCase());
    }
    return new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}_])${escapeRegExp(word)}(?=$|[^\\p{L}\\p{M}\\p{N}_])`, 'iu').test(text);
  });
}

/** Analyze source text for word/sentence count, estimated CEFR level, key terms, and grammar patterns. */
export function analyzeSourceText(text: string, stopWords?: ReadonlySet<string>): TextAnalysisSummary {
  const words = text.match(/[\p{L}\p{M}'’-]+/gu) || [];
  const sentences = text.split(/(?<=[.!?。！？])\s+/u).filter(Boolean);
  const avgWordLen = words.length ? words.reduce((sum, w) => sum + w.length, 0) / words.length : 0;
  const estimatedLevel: 'A1-A2' | 'B1-B2' | 'C1-C2' =
    avgWordLen >= 6.2 || words.length >= 28 ? 'C1-C2' : avgWordLen >= 4.8 || words.length >= 14 ? 'B1-B2' : 'A1-A2';

  const seen = new Set<string>();
  const keyTerms: Array<{ word: string; lemma: string; role: string; note: string }> = [];
  for (const token of words) {
    const lower = token.toLocaleLowerCase();
    if (lower.length < 5 || stopWords?.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    const lemma = lemmatizeEnglishWord(lower);
    const role = lower.endsWith('ly')
      ? 'Adverb'
      : lower.endsWith('tion') ||
          lower.endsWith('ment') ||
          lower.endsWith('ness') ||
          lower.endsWith('ence') ||
          lower.endsWith('ance')
        ? 'Noun'
        : lower.endsWith('ive') || lower.endsWith('ous') || lower.endsWith('ful') || lower.endsWith('able')
          ? 'Adjective'
          : lower.endsWith('ing') || lower.endsWith('ed')
            ? 'Verb form'
            : 'Core term';
    keyTerms.push({
      word: token,
      lemma,
      role,
      note: lemma !== lower ? `Base form: "${lemma}"` : `High-utility ${role.toLowerCase()}`,
    });
    if (keyTerms.length >= 5) break;
  }

  return {
    wordCount: words.length,
    sentenceCount: Math.max(1, sentences.length),
    estimatedLevel,
    keyTerms,
    grammarPatterns: [],
  };
}
