import { isBe, pronoun } from '../../../src/tokens.ts';
import { Candidate, Sentence, words, type Trace as ContextualTrace } from '../../contextual/engine/context.ts';

import lexicon from './lexicon.json';

export { lexicon };

// All positions are sentence-local token indices. No character ranges are used to infer roles.
export type Roles = {
  verb: number | null;
  predicate: number | null;
  subject: number | null;
  auxiliaries: number[];
  governor: number | null;
  object: number | null;
  complement: string;
  inverted: boolean;
  question: boolean;
  wh: string;
  negative: boolean;
};
export type Trace = ContextualTrace & {
  roles?: Roles;
  failure?: 'role' | 'abstention' | 'span';
  spanError?: string;
};

export class Cue extends Candidate {
  declare trace?: Trace;
  readonly roles: Roles = {
    verb: null,
    predicate: null,
    subject: null,
    auxiliaries: [],
    governor: null,
    object: null,
    complement: 'unknown',
    inverted: false,
    question: false,
    wh: '',
    negative: false,
  };
  constructor(c: Sentence, i: number, id: 'purpose' | 'present-perfect', sentence: number, trace: boolean) {
    super(c, i, id, sentence, trace);
    if (this.trace) this.trace.roles = this.roles;
  }

  decline(reason: string, alternative?: string, failure: 'role' | 'abstention' = 'abstention') {
    if (this.trace) this.trace.failure = failure;
    return this.reject(reason, alternative);
  }
  accept(reason: string) {
    if (this.trace) {
      const [sense, ...others] = this.trace.alternatives;
      this.trace.sense = sense;
      this.trace.decision = reason;
      this.evidence('context', sense, reason, others);
    }
    return this.roles;
  }
}

export function modifier(c: Sentence, j: number) {
  return (
    words.modifier.has(c.at(j)) ||
    lexicon.degreeAdverbs.includes(c.at(j)) ||
    /^[a-z]{3,}ly$/.test(c.at(j)) ||
    (c.pos(j) === 'ADV' && c.dep(j) === 'advmod')
  );
}

export function skip(c: Sentence, j: number) {
  while (modifier(c, j)) j++;
  return j;
}

export function child(c: Sentence, parent: number, relation: RegExp) {
  return c.parsed?.relations.findIndex((r) => r.head === parent && relation.test(r.dep)) ?? -1;
}

export function subjectBefore(c: Sentence, j: number) {
  if (/^[”’")\]]$/.test(c.at(j))) j--;
  if (c.at(j) === ',') {
    const opening = c.tokens.slice(0, j).findLastIndex((t) => t.word === ',');
    if (opening > 0) j = opening - 1;
  }
  while (j >= 0 && (modifier(c, j) || isBe(c.at(j)) || words.nonPerfectAuxiliary.has(c.at(j)))) j--;
  if (pronoun(c.at(j)) || /^(?:that|which)$/.test(c.at(j)) || (!c.boundary(j) && !words.boundary.has(c.at(j))))
    return j;
  return null;
}

export function objectAfter(c: Sentence, verb: number) {
  const head = child(c, verb, /^(?:dobj|obj|attr|ccomp)$/);
  if (head > verb) return head;
  const j = verb + (c.has('particleVerb', verb) && c.has('particles', verb + 1) ? 2 : 1);
  if (c.boundary(j) || words.boundary.has(c.at(j)) || modifier(c, j)) return null;
  return j;
}
