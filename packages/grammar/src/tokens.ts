import type { Lexicon } from './data.ts';

export type Span = { start: number; end: number };
export type Token = Span & { word: string };
export type Match = { spans: Span[]; question?: boolean; negative?: boolean };

export function normalize(text: string) {
  return text.trim().normalize('NFC');
}

// Keep punctuation as barriers. JavaScript indices and string slices are both in UTF-16.
export function* sentences(text: string) {
  let tokens: Token[] = [];
  for (const match of text.matchAll(/[\p{L}\p{M}\d]+(?:['’][\p{L}\p{M}]+)*|[^\s]/gu)) {
    const start = match.index!;
    const end = start + match[0].length;
    const word = match[0].toLowerCase().replaceAll('’', "'");
    const split = /^(i|he|she|it|we|you|they|there|who|what|that)('(ve|s|re|m|ll|d))$/.exec(word);
    if (split) {
      const pivot = start + split[1].length;
      tokens.push({ word: split[1], start, end: pivot }, { word: split[2], start: pivot, end });
    } else tokens.push({ word, start, end });
    if (/^[.!?;…]$/.test(word)) {
      yield tokens;
      tokens = [];
    }
  }
  if (tokens.length) yield tokens;
}

export const isWord = (word: string) => /^[\p{L}\d]/u.test(word);
export const isBe = (word: string) => /^(?:am|is|are|was|were|isn't|aren't|wasn't|weren't|'m|'s|'re)$/.test(word);
export const determiner = (word: string) =>
  /^(?:a|an|the|this|these|those|that|my|our|your|his|her|its|their|some|any|no|each|every|several|many|much|few|all|enough|another|both|one|two|three|four|five|six|seven|eight|nine|ten|\d+)$/.test(
    word,
  );
export const pronoun = (word: string) =>
  /^(?:i|you|he|she|we|they|it|there|someone|anyone|everyone|nobody|everybody|somebody|anybody|something|everything|anything|who|what)$/.test(
    word,
  );
export const isProgressive = (word: string) =>
  /^[a-z]{2,}ing$/.test(word) &&
  !/^(?:something|anything|nothing|everything|morning|evening|building|ceiling|thing|ring|king|wing|spring|string|wedding|meeting)$/.test(
    word,
  );

export class Context {
  tokens: Token[];
  lex: Lexicon;
  constructor(tokens: Token[], lex: Lexicon) {
    this.tokens = tokens;
    this.lex = lex;
  }
  at(i: number) {
    return this.tokens[i]?.word ?? '';
  }
  boundary(i: number) {
    return !isWord(this.at(i));
  }
  span(i: number, j = i): Span {
    return { start: this.tokens[i].start, end: this.tokens[j].end };
  }
  match(i: number, j = i): Match {
    return { spans: [this.span(i, j)] };
  }
  skipModifiers(i: number) {
    while (this.lex.modifier.has(this.at(i)) || /^[a-z]{3,}ly$/.test(this.at(i))) i++;
    return i;
  }
  participle(i: number) {
    const word = this.at(i);
    if (this.lex.participle.has(word)) return true;
    return /^[a-z]{2,}ed$/.test(word) && !this.lex.notParticiple.has(word);
  }
  // Inversion interrupts the phrase. Only skip a subject when the auxiliary opens a question.
  predicate(i: number, begins: (index: number) => boolean) {
    const direct = this.skipModifiers(i + 1);
    if (begins(direct)) return { start: i + 1, verb: direct };
    if (
      this.at(i).startsWith("'") ||
      (!this.boundary(i - 1) &&
        !/^(?:when|where|what|why|how|long|often|times|ever|and|or|but|yet)$/.test(this.at(i - 1)))
    )
      return;
    if (!isWord(this.at(i + 1)) || this.lex.modifier.has(this.at(i + 1))) return;
    const last = pronoun(this.at(i + 1)) ? i + 2 : i + 5;
    for (let start = i + 2; start <= last && !this.boundary(start - 1); start++) {
      if (start === i + 2 && determiner(this.at(i + 1))) continue;
      const verb = this.skipModifiers(start);
      if (begins(verb)) return { start, verb };
    }
  }
  auxiliary(i: number, start: number, end: number): Match {
    const question = start !== i + 1;
    return {
      spans: question ? [this.span(i), this.span(start, end)] : [this.span(i, end)],
      question,
      negative: this.at(i).endsWith("n't") || this.at(start) === 'not' || this.at(start) === 'never',
    };
  }
}
