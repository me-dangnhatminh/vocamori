import { classifySelection, segmentCaptionTokens, type CaptionSegmentToken } from '@vocamori/shared';

// A drag may go backwards, but must not join words across punctuation.
export function selectedPhrase(tokens: CaptionSegmentToken[], start: number, end: number, language: string) {
  if (start === end || !tokens[start]?.isWord || !tokens[end]?.isWord) return;
  const range = tokens.slice(Math.min(start, end), Math.max(start, end) + 1);
  if (range.some((token) => !token.isWord && token.text.trim())) return;
  const phrase = range
    .filter((token) => token.isWord)
    .map((token) => token.text)
    .join(' ');
  return classifySelection(phrase, language) === 'phrase' ? phrase : undefined;
}

// Keep blank slots when a learner skips a word. The native textarea owns the
// free-form draft and its selection, including IME composition and undo.
export function splitDraft(value: string, length: number) {
  const parts = value.replace(/[\r\n\t]/g, ' ').split(' ');
  const values = Array.from({ length }, (_, i) => parts[i] ?? '');
  if (length && parts.length > length) values[length - 1] = parts.slice(length - 1).join(' ');
  return values;
}

// YouTube's public transcript supplies segment boundaries. Approximate reading
// progress by word length, never by wall time or invented word timestamps.
export function readingProgress(time: number, start: number, end: number) {
  return end > start ? Math.min(1, Math.max(0, (time - start) / (end - start))) : 0;
}

// Each timestamp represents one sentence even if a word appears twice in it.
export function indexTerms<T extends { source: string }>(
  lines: T[],
  language: string,
  saved: (tokens: CaptionSegmentToken[]) => Map<number, string>,
  onlySaved: boolean,
  terms = new Map<string, T[]>(),
) {
  for (const cue of lines) {
    const tokens = segmentCaptionTokens(cue.source, language);
    const matches = saved(tokens);
    const used = new Set<string>();
    tokens.forEach(({ text, isWord }, i) => {
      if (!isWord || (onlySaved && !matches.has(i))) return;
      const key = (matches.get(i) ?? text).normalize('NFC').toLowerCase();
      if (used.has(key)) return;
      used.add(key);
      if (!terms.has(key)) terms.set(key, []);
      terms.get(key)!.push(cue);
    });
  }
  return terms;
}
