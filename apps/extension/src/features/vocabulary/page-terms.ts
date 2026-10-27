export function escapeRegExp(value: string): string {
  return value.split("").map(character => "\\^$.*+?()[]{}|".includes(character) ? "\\" + character : character).join("");
}

export const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export function wordsOnPage(terms: string[], text: string): string[] {
  const tokens = new Set((text.match(/[\p{L}\p{M}\p{N}_]+/gu) || []).map(token => token.toLocaleLowerCase()));
  const lowerText = text.toLocaleLowerCase();
  const locale = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? "ja" : "zh";
  const cjkWords = new Set([...new Intl.Segmenter(locale, { granularity: "word" }).segment(text)]
    .filter(part => part.isWordLike).map(part => part.segment.toLocaleLowerCase()));
  return terms.filter(word => CJK_CHAR.test(word) ?
    (word.length === 1 ? cjkWords.has(word.toLocaleLowerCase()) : lowerText.includes(word.toLocaleLowerCase()))
    : /^[\p{L}\p{M}\p{N}_]+$/u.test(word)
    ? tokens.has(word.toLocaleLowerCase())
    : new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}_])${escapeRegExp(word)}(?=$|[^\\p{L}\\p{M}\\p{N}_])`, "iu").test(text));
}
