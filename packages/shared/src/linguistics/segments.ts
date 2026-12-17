/** Matches Han (Chinese/Kanji), Hiragana, or Katakana characters. */
export const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export interface CaptionSegmentToken {
  text: string;
  isWord: boolean;
}

const wordSegmenters = new Map<string, Intl.Segmenter>();

export function wordSegmenter(text: string, language?: string) {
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
