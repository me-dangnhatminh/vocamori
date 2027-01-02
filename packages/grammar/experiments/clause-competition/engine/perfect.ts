import { determiner, isProgressive, type Token } from '../../../src/tokens.ts';
import { selectPerfect } from '../../clause/engine/perfect.ts';
import { Cue as ClauseCue, lexicon, modifier, skip } from '../../clause/engine/roles.ts';
import { Sentence, words } from '../../contextual/engine/context.ts';
import type { Passage } from '../../shared/passage.ts';
import type { Cue, Evidence, Reading } from './types.ts';

class PerfectSentence extends Sentence {
  constructor(
    tokens: Token[],
    private readonly evidence: Evidence[][],
  ) {
    super(tokens);
  }

  override participle(j: number) {
    return super.participle(j) || (!this.has('pastOnly', j) && !!this.evidence[j]?.some((e) => e.pos === 'VBN'));
  }
}

function degree(c: Sentence, j: number) {
  return /^(?:very|too|so|extremely)$/.test(c.at(j)) || lexicon.degreeAdverbs.includes(c.at(j));
}

// A related state adjective leaves a bare -ing complement open to two readings.
// This is lexical evidence only. An object or degree modifier can settle the role.
function possibleQuality(word: string) {
  const stem = word.slice(0, -3);
  return [stem + 'ed', stem + 'd'].some((w) => words.nonPassive.has(w) || words.predicateAdjective.has(w));
}

export function perfect(p: Passage, cue: Cue, evidence: Evidence[][]): Reading[] {
  const { i, sentence } = cue;
  const c = new PerfectSentence(p.tokens[sentence], evidence);
  // Reuse Clause's subject, governor and inversion analysis. Its progressive
  // rejection is not a veto here: the two readings compete at the same cue.
  const x = new ClauseCue(c, i, 'present-perfect', sentence, false);
  const accepted = selectPerfect(x, false);
  const { subject, verb, predicate, inverted, question, negative, wh, governor } = x.roles;
  if (governor !== null) return [];

  const simple: Reading = { sense: 'perfect', conceptId: 'present-perfect', support: [], against: [] };
  const continuous: Reading = {
    sense: 'progressive',
    conceptId: 'present-perfect-continuous',
    support: [],
    against: [],
  };
  const readings = [simple, continuous];
  if (subject === null) {
    if (c.at(skip(c, i + 1)) !== 'been') return [];
    for (const reading of readings) reading.against.push('subject: missing subject for perfect auxiliary');
    return readings;
  }
  if (verb === null || predicate === null) {
    if (!/^ha(?:s|ve)$/.test(c.at(i)) || !determiner(c.at(i + 1)) || c.boundary(i + 2)) return [];
    const reason = 'complement: lexical have takes a determined noun phrase';
    simple.against.push(reason);
    continuous.against.push(reason);
    return [...readings, { sense: 'possession', conceptId: null, support: [reason], against: [] }];
  }

  let resume = verb;
  while (resume > i + 2 && modifier(c, resume - 1)) resume--;
  const form = { start: i, resume: inverted ? resume : undefined, question, negative, wh };
  simple.form = { ...form, end: predicate };
  const been = c.at(verb) === 'been';
  let tail = skip(c, verb + 1);
  while (degree(c, tail)) tail++;
  const word = c.at(tail);
  const tags = evidence[tail] ?? [];
  const verbal = tags.some((e) => e.pos === 'VBG');
  const object = determiner(c.at(tail + 1)) || words.objectPronoun.has(c.at(tail + 1));
  const ing = isProgressive(word) || verbal || (object && word.endsWith('ing') && words.base.has(word.slice(0, -3)));
  if (!been || !ing) {
    if (!accepted) return [];
    simple.support.push('auxiliary: present have governs a participle with a subject');
    continuous.against.push('predicate: no verbal -ing complement of been');
    for (const j of new Set([verb, predicate])) {
      for (const e of evidence[j] ?? []) if (e.pos === 'VBN') simple.support.push(e.source + ': VBN ' + e.lemma);
    }
    return readings;
  }

  simple.form.end = verb;
  continuous.form = { ...form, end: tail };
  for (const e of tags) {
    if (e.pos === 'VBG') continuous.support.push(e.source + ': VBG ' + e.lemma);
    if (/^(?:NN|JJ)/.test(e.pos)) simple.support.push(e.source + ': ' + e.pos + ' ' + e.lemma);
  }
  // An evaluative noun phrase can identify a preferred activity even
  // when the head noun alone could also be the actor in another clause.
  const category =
    determiner(c.at(subject - 2)) && /^favou?rite$/.test(c.at(subject - 1)) && !object && c.boundary(tail + 1);
  const nominal = c.has('nominalSubject', subject) || category;
  const graded = degree(c, tail - 1);
  if (nominal || graded) {
    const reason = nominal
      ? 'subject: activity category takes a nominal complement'
      : 'complement: degree modifier introduces a property';
    simple.support.push(reason);
    continuous.against.push(reason);
  }
  // A gerund naming an activity can itself take an object.
  if (!nominal && object) {
    const reason = 'predicate: -ing form governs an object';
    continuous.support.push(reason);
    simple.against.push(reason);
  }
  if (!nominal && !graded && !object) {
    continuous.support.push('auxiliary: subject and present have govern been with an -ing predicate');
    if (possibleQuality(word) || tags.some((e) => e.pos === 'JJ'))
      simple.support.push('complement: bare predicate can also be a property');
  }
  return readings;
}
