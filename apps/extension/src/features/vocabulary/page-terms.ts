export function escapeRegExp(value: string): string {
  return value.split("").map(character => "\\^$.*+?()[]{}|".includes(character) ? "\\" + character : character).join("");
}

export function wordsOnPage(terms: string[], text: string): string[] {
  return terms.filter(word => new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}_])${escapeRegExp(word)}(?=$|[^\\p{L}\\p{M}\\p{N}_])`, "iu").test(text));
}
