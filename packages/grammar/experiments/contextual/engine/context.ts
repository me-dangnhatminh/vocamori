import { compile, data } from '../../../src/data.ts';
import { concepts, type Span } from '../../../src/index.ts';
import { Context, determiner, isBe, pronoun, type Token } from '../../../src/tokens.ts';
import type { Pos, Relation } from '../../shared/passage.ts';
import lex from './lexicon.json';
import templates from './templates.json';

export const { words, byTrigger } = compile(data, concepts);
export type Concept = keyof typeof lex.alternatives;
export type Parsed = { tags: Pos[]; relations: Relation[] };
export type Trace = {
  sentence: number;
  conceptId: string;
  trigger: Span;
  alternatives: string[];
  reason: string;
  evidence: { source: string; for: string; against: string[]; detail: string }[];
  sense: string | null;
  decision: string;
  spans: Span[];
  boundary: string;
  template: string | null;
  variables: Record<string, string>;
  explanation: string | null;
};
export type Reading = {
  start: number;
  end: number;
  resume?: number;
  negative?: boolean;
  question?: boolean;
  boundary: string;
  sense: string;
};
const terms = Object.fromEntries(Object.entries(lex.terms).map(([k, v]) => [k, new Set(v.split(' '))])) as Record<
  keyof typeof lex.terms,
  Set<string>
>;
if (
  ![lex, templates].every((d) => /^3\.\d+\.\d+$/.test(d.version)) ||
  concepts.some((id) => !Object.hasOwn(lex.alternatives, id) || !Object.hasOwn(templates.notes, id))
)
  throw Error('Invalid contextual dataset');

export class Sentence extends Context {
  readonly parsed?: Parsed;
  constructor(tokens: Token[], parsed?: Parsed) {
    super(tokens, words);
    this.parsed = parsed;
  }
  has(key: keyof typeof terms, j: number) {
    return terms[key].has(this.at(j));
  }
  tag(j: number) {
    return this.parsed?.tags[j]?.tag;
  }
  pos(j: number) {
    return this.parsed?.tags[j]?.pos;
  }
  dep(j: number) {
    return this.parsed?.relations[j]?.dep;
  }
  head(j: number) {
    return this.parsed?.relations[j]?.head ?? -1;
  }
  nominal(j: number) {
    return this.pos(j) === 'NOUN' || this.pos(j) === 'PROPN';
  }
  base(j: number) {
    return words.base.has(this.at(j)) || this.has('infinitive', j) || this.tag(j) === 'VB';
  }
  override participle(j: number) {
    return super.participle(j) || this.has('verbs', j) || (this.tag(j) === 'VBN' && !this.has('pastOnly', j));
  }
  negated(start: number, end: number) {
    for (let j = start; j <= end; j++) if (/^(?:not|never|cannot)$|n't$/.test(this.at(j))) return true;
    return false;
  }
  left(i: number) {
    let j = i;
    while (
      j > i - 14 &&
      !this.boundary(j - 1) &&
      !/^(?:and|but|because|if|although|that|who|which)$/.test(this.at(j - 1))
    )
      j--;
    return j;
  }
  wh(i: number) {
    const j = this.left(i);
    if (j > 0 && this.at(j - 1) === 'who' && this.boundary(j - 2)) return 'who';
    if (!this.has('questionWords', j)) return '';
    const pair = this.at(j) + ' ' + this.at(j + 1);
    return Object.hasOwn(templates.focus, pair) ? pair : this.at(j);
  }
  // A bounded subject slot accommodates names, modified nouns and prepositional phrases.
  chain(i: number, begins: (j: number) => boolean) {
    let direct = this.skipModifiers(i + 1);
    if (this.at(direct) === 'quite') direct++;
    if (begins(direct)) return { verb: direct, resume: undefined };
    if (
      this.at(i).startsWith("'") ||
      this.boundary(i + 1) ||
      (this.left(i) !== i && !this.wh(i) && this.dep(i) !== 'aux')
    )
      return;
    const subject = this.at(i + 1);
    for (let j = i + 2; j <= i + 13 && !this.boundary(j - 1); j++) {
      if (j === i + 2 && determiner(subject) && !/^(?:this|these|those|that)$/.test(subject)) continue;
      const verb = this.skipModifiers(j);
      if (begins(verb)) return { verb, resume: j };
      if (pronoun(subject) || isBe(this.at(j))) break;
    }
  }
}

export class Candidate {
  readonly c: Sentence;
  readonly i: number;
  readonly id: Concept;
  trace?: Trace;
  constructor(c: Sentence, i: number, id: Concept, sentence: number, trace: boolean) {
    this.c = c;
    this.i = i;
    this.id = id;
    if (!trace) return;
    this.trace = {
      sentence,
      conceptId: id,
      trigger: c.span(i),
      alternatives: lex.alternatives[id],
      reason: 'lexical trigger ' + c.at(i),
      evidence: [],
      sense: null,
      decision: '',
      spans: [],
      boundary: '',
      template: null,
      variables: {},
      explanation: null,
    };
    this.evidence('lexicon', lex.alternatives[id][0], 'possible cue ' + c.at(i), []);
  }
  evidence(source: string, sense: string, detail: string, against: string[]) {
    this.trace?.evidence.push({ source, for: sense, detail, against });
  }
  reject(detail: string, other?: string) {
    if (this.trace) {
      this.trace.decision = detail;
      this.evidence('context', other ?? 'undetermined', detail, [lex.alternatives[this.id][0]]);
    }
    return undefined;
  }
  choose(
    detail: string,
    start: number,
    end: number,
    boundary: string,
    options: Partial<Pick<Reading, 'negative' | 'question' | 'sense' | 'resume'>> = {},
  ): Reading {
    const sense = options.sense ?? lex.alternatives[this.id][0];
    if (this.trace) {
      this.trace.decision = detail;
      this.trace.sense = sense;
      this.evidence(
        'context',
        sense,
        detail,
        this.trace.alternatives.filter((s) => s !== sense),
      );
    }
    return { sense, start, end, boundary, ...options };
  }
  syntax(j: number, sense: string, against: string[]) {
    const { c } = this;
    if (c.parsed && this.trace && c.tokens[j])
      this.evidence('spaCy', sense, [c.at(j), c.tag(j), c.pos(j), c.dep(j), '→', c.at(c.head(j))].join(' '), against);
  }
}
