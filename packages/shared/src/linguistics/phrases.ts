import { lemmatizeEnglishWord } from './morphology.ts';
import { CJK_CHAR, wordSegmenter } from './segments.ts';

const clean = (text: string) => text.normalize('NFC').trim().replace(/\s+/gu, ' ');

const trimPunctuation = (value: string) => value.replace(/^[“"‘'(«「『【]+|[”"’')»」』】,，、;:]+$/gu, '').trim();

const token = /[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*/gu;

export function selectedWordToken(text: string): string | null {
  if (/[。！？]/u.test(text)) return null;
  const words = text.match(token);
  if (words?.length !== 1 || !/^[\s\p{P}]*$/u.test(text.replace(token, ''))) return null;
  if (CJK_CHAR.test(text)) {
    const segments = wordSegmenter(text)?.segment(text);
    if (!segments && words[0]!.length > 1) return null;
    if (segments && Array.from(segments).filter((item) => item.isWordLike).length !== 1) return null;
  }
  return words[0]!;
}

export function classifySelection(text: string, sourceLanguage = 'en'): 'word' | 'phrase' | 'sentence' {
  const value = trimPunctuation(clean(text));
  // Only the passage path can save more than 100 characters.
  if (clean(text).length > 100 || /[。！？]/u.test(value)) return 'sentence';
  if (selectedWordToken(value)) return 'word';
  if (CJK_CHAR.test(value)) return 'sentence';
  const words = value.match(token) || [];
  const lower = value.toLowerCase();
  if (words.length < 2 || words.length > 6 || words.join(' ') !== value) return 'sentence';
  // Lightweight routing only. Keep recognition independent of vocabulary downloads.
  if (
    sourceLanguage === 'en' &&
    (/^(?:please|let['’]s|do|did|does|don['’]t|is|are|can|could|will|would|should) /u.test(lower) ||
      /^(?:i|we|you|he|she|they|it|who|where|when|why|how|what)(?:['’]\w+)? /u.test(lower) ||
      /(?:^| )(?:am|is|are|was|were|has|have|had|did|does|can|could|will|would|should|must) /u.test(lower))
  )
    return 'sentence';
  if (sourceLanguage === 'vi' && /^(?:tôi|chúng tôi|chúng ta|họ|bạn|anh ấy|cô ấy|nó) /u.test(lower)) return 'sentence';
  return 'phrase';
}

export function readingSurface(text: string, sourceLanguage = 'en') {
  const value = clean(text);
  switch (classifySelection(value, sourceLanguage)) {
    case 'word':
      return selectedWordToken(value)!;
    case 'phrase':
      return trimPunctuation(value);
    case 'sentence':
      return value;
  }
}

/** Search candidates only. Keep the exact surface first and never derive a saved identity. */
export function readingForms(word: string, sourceLanguage = 'en'): string[] {
  const surface = readingSurface(word, sourceLanguage).toLowerCase();
  if (!surface) return [];
  if (sourceLanguage !== 'en') return [surface];
  const stem = lemmatizeEnglishWord(surface.split(' ')[0]!);
  return stem && stem !== surface.split(' ')[0]
    ? [surface, stem + surface.slice(surface.split(' ')[0]!.length)]
    : [surface];
}
