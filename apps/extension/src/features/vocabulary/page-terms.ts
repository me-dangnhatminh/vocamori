export function escapeRegExp(value: string): string {
  return value.split("").map(character => "\\^$.*+?()[]{}|".includes(character) ? "\\" + character : character).join("");
}

export function wordsOnPage(terms: string[], text: string): string[] {
  const tokens = new Set((text.match(/[\p{L}\p{M}\p{N}_]+/gu) || []).map(token => token.toLocaleLowerCase()));
  return terms.filter(word => /^[\p{L}\p{M}\p{N}_]+$/u.test(word)
    ? tokens.has(word.toLocaleLowerCase())
    : new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}_])${escapeRegExp(word)}(?=$|[^\\p{L}\\p{M}\\p{N}_])`, "iu").test(text));
}
