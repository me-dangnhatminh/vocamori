/**
 * @lingora/shared/linguistics — Morphology, English Lemmatization, CJK Segmentation & CEFR Text Analysis
 */

import type { TextAnalysisSummary } from '../types/index.ts';
import { escapeRegExp } from '../utils/index.ts';

export * from './dictionary.ts';
export * from './phrases.ts';

/** Matches Han (Chinese/Kanji), Hiragana, or Katakana characters. */
export const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

// Lookup candidates only: these do not change stored vocabulary identities.
const IRREGULAR_LOOKUP_FORMS: Record<string, string> = {
  went: 'go',
  gone: 'go',
  was: 'be',
  were: 'be',
  been: 'be',
  had: 'have',
  did: 'do',
  done: 'do',
  said: 'say',
  saw: 'see',
  seen: 'see',
  came: 'come',
  took: 'take',
  taken: 'take',
  gave: 'give',
  given: 'give',
  made: 'make',
  knew: 'know',
  known: 'know',
  thought: 'think',
  found: 'find',
  told: 'tell',
  became: 'become',
  began: 'begin',
  begun: 'begin',
  brought: 'bring',
  bought: 'buy',
  wrote: 'write',
  written: 'write',
  spoke: 'speak',
  spoken: 'speak',
  ate: 'eat',
  eaten: 'eat',
  drank: 'drink',
  drunk: 'drink',
  ran: 'run',
  sang: 'sing',
  sung: 'sing',
  drove: 'drive',
  driven: 'drive',
  broke: 'break',
  broken: 'break',
  chose: 'choose',
  chosen: 'choose',
  fell: 'fall',
  fallen: 'fall',
  felt: 'feel',
  kept: 'keep',
  left: 'leave',
  lost: 'lose',
  met: 'meet',
  paid: 'pay',
  read: 'read',
  sent: 'send',
  sat: 'sit',
  slept: 'sleep',
  stood: 'stand',
  taught: 'teach',
  understood: 'understand',
  wore: 'wear',
  worn: 'wear',
  won: 'win',
  built: 'build',
  caught: 'catch',
};

const SILENT_E_LOOKUP_STEMS = new Set([
  'bak',
  'believ',
  'bik',
  'chang',
  'clos',
  'com',
  'danc',
  'driv',
  'giv',
  'hop',
  'lik',
  'liv',
  'lov',
  'mak',
  'mov',
  'notic',
  'ris',
  'sav',
  'smil',
  'tak',
  'us',
  'writ',
]);

/** Generate candidate English base forms (lemmas) for dictionary lookup fallback. */
export function deriveLemmaCandidates(word: string): string[] {
  const lower = word.toLowerCase();
  const candidates = new Set<string>([word, lower]);
  const irregular = Object.hasOwn(IRREGULAR_LOOKUP_FORMS, lower) ? IRREGULAR_LOOKUP_FORMS[lower] : undefined;
  if (irregular) candidates.add(irregular);
  if (lower.length > 4) {
    if (lower.endsWith('ies')) candidates.add(lower.slice(0, -3) + 'y');
    if (lower.endsWith('ves')) {
      candidates.add(lower.slice(0, -3) + 'f');
      candidates.add(lower.slice(0, -3) + 'fe');
    }
    if (lower.endsWith('ing') && lower.length > 5) {
      const stem = lower.slice(0, -3);
      if (SILENT_E_LOOKUP_STEMS.has(stem)) candidates.add(stem + 'e');
      candidates.add(stem);
      candidates.add(stem + 'e');
      if (/(.)\1$/.test(stem)) candidates.add(stem.slice(0, -1));
    }
    if (lower.endsWith('ed') && lower.length > 4) {
      const stem = lower.slice(0, -2);
      if (SILENT_E_LOOKUP_STEMS.has(stem)) candidates.add(stem + 'e');
      candidates.add(stem);
      candidates.add(lower.slice(0, -1));
      if (/(.)\1$/.test(stem)) candidates.add(stem.slice(0, -1));
    }
    if (lower.endsWith('ly') && lower.length > 4) {
      candidates.add(lower.slice(0, -2));
      if (lower.endsWith('ily')) candidates.add(lower.slice(0, -3) + 'y');
    }
    if (lower.endsWith('es')) candidates.add(lower.slice(0, -2));
  }
  if (lower.endsWith('s') && !lower.endsWith('ss') && lower.length > 3) {
    candidates.add(lower.slice(0, -1));
  }
  return [...candidates].filter(Boolean);
}

/** Deterministic English word lemmatizer shared by vocabulary indexing and text analysis. */
export function lemmatizeEnglishWord(raw: string): string {
  const word = raw.toLowerCase().replace(/[^a-z'-]/g, '');
  if (word.length <= 3) return word;
  const candidates = new Set(deriveLemmaCandidates(word));
  const pick = (candidate: string) => (candidates.has(candidate) ? candidate : word);
  if (word.endsWith('ies') && word.length > 4) return pick(word.slice(0, -3) + 'y');
  if (word.endsWith('ves') && word.length > 4) return pick(word.slice(0, -3) + 'f');
  if (word.endsWith('ing') && word.length > 5) {
    const stem = word.slice(0, -3);
    return pick(/(.)\1$/.test(stem) ? stem.slice(0, -1) : stem);
  }
  if (word.endsWith('ed') && word.length > 4) {
    const stem = word.slice(0, -2);
    return pick(/(.)\1$/.test(stem) ? stem.slice(0, -1) : stem);
  }
  if (word.endsWith('es') && /(sh|ch|x|s|z)es$/.test(word)) return pick(word.slice(0, -2));
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) {
    return pick(word.slice(0, -1));
  }
  return word;
}

export interface CaptionSegmentToken {
  text: string;
  isWord: boolean;
}

const wordSegmenters = new Map<string, Intl.Segmenter>();

function wordSegmenter(text: string, language?: string) {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return undefined;
  const locale =
    language && /^(?:ja|zh|ko)/i.test(language)
      ? language
      : /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)
        ? 'ja'
        : 'zh';
  let segmenter = wordSegmenters.get(locale);
  if (!segmenter) {
    segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
    if (wordSegmenters.size < 8) wordSegmenters.set(locale, segmenter);
  }
  return segmenter;
}

/**
 * Segment subtitle/caption text into clickable word tokens and non-word separators.
 * Uses `Intl.Segmenter` automatically when CJK characters are present so Japanese/Chinese
 * sentences without spaces split cleanly into interactive words.
 */
export function segmentCaptionTokens(text: string, language?: string): CaptionSegmentToken[] {
  if (!text) return [];
  const segmenter = CJK_CHAR.test(text) ? wordSegmenter(text, language) : undefined;
  if (segmenter) {
    return Array.from(segmenter.segment(text), (part) => ({
      text: part.segment,
      isWord: Boolean(part.isWordLike),
    }));
  }
  return text
    .split(/([\p{L}][\p{L}\p{M}'’\-]*)/gu)
    .filter(Boolean)
    .map((part) => ({
      text: part,
      isWord: /^[\p{L}][\p{L}\p{M}'’\-]*$/u.test(part),
    }));
}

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
export function analyzeSourceText(text: string): TextAnalysisSummary {
  const words = text.match(/[\p{L}\p{M}'’-]+/gu) || [];
  const sentences = text.split(/(?<=[.!?。！？])\s+/u).filter(Boolean);
  const avgWordLen = words.length ? words.reduce((sum, w) => sum + w.length, 0) / words.length : 0;
  const estimatedLevel: 'A1-A2' | 'B1-B2' | 'C1-C2' =
    avgWordLen >= 6.2 || words.length >= 28 ? 'C1-C2' : avgWordLen >= 4.8 || words.length >= 14 ? 'B1-B2' : 'A1-A2';

  const stopWords = new Set([
    'the',
    'and',
    'that',
    'have',
    'for',
    'not',
    'with',
    'you',
    'this',
    'but',
    'his',
    'from',
    'they',
    'say',
    'her',
    'she',
    'will',
    'one',
    'all',
    'would',
    'there',
    'their',
    'what',
    'out',
    'about',
    'who',
    'get',
    'which',
    'when',
    'make',
    'can',
    'like',
    'time',
    'just',
    'him',
    'know',
    'take',
    'into',
    'year',
    'your',
    'some',
    'could',
    'them',
    'see',
    'other',
    'than',
    'then',
    'now',
    'look',
    'only',
    'come',
    'its',
    'over',
    'think',
    'also',
    'was',
    'were',
    'are',
    'been',
    'has',
    'had',
    'way',
    'tell',
  ]);

  const seen = new Set<string>();
  const keyTerms: Array<{ word: string; lemma: string; role: string; note: string }> = [];
  for (const token of words) {
    const lower = token.toLocaleLowerCase();
    if (lower.length < 5 || stopWords.has(lower) || seen.has(lower)) continue;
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

  const grammarPatterns: Array<{ pattern: string; explanation: string }> = [];
  if (/\bthere\s+(?:is|are|was|were)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: 'There + be (Existential clause)',
      explanation: 'Introduces the existence or presence of a state, idea, or distinction.',
    });
  }
  if (/\b(?:have|has|had)\s+\w+(?:ed|en)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: 'Perfect Aspect (have/has + V-ed)',
      explanation: 'Connects a past action or experience to the present moment.',
    });
  }
  if (/\b(?:although|however|despite|while|whereas|yet)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: 'Contrastive Discourse Marker',
      explanation: 'Signals a contrast or nuanced concession between two clauses.',
    });
  }
  if (/\b(?:in the way|the way that|how)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: 'Manner Relative Clause',
      explanation: "Describes how an action is performed ('in the way [that] + clause').",
    });
  }
  if (!grammarPatterns.length && words.length > 3) {
    grammarPatterns.push({
      pattern: sentences.length > 1 ? 'Multi-clause Discourse' : 'Declarative Clause Structure',
      explanation: `Contains ${words.length} words across ${sentences.length || 1} sentence(s) (${estimatedLevel} complexity).`,
    });
  }

  return {
    wordCount: words.length,
    sentenceCount: Math.max(1, sentences.length),
    estimatedLevel,
    keyTerms,
    grammarPatterns,
  };
}
