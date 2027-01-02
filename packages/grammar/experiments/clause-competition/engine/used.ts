import { determiner, isBe, pronoun } from '../../../src/tokens.ts';
import { modifier, objectAfter } from '../../clause/engine/roles.ts';
import { Sentence, words } from '../../contextual/engine/context.ts';
import type { Passage } from '../../shared/passage.ts';
import type { Cue, Evidence, Reading } from './types.ts';

function auxiliary(c: Sentence, i: number, left: number) {
  for (let start = i - 1; start >= left; start--) {
    const word = c.at(start);
    const did = /^did(?:n't)?$/.test(word);
    if (!did && !isBe(word) && !/^(?:be|being|been)$/.test(word)) continue;
    let resume = i;
    while (resume > start + 1 && modifier(c, resume - 1)) resume--;
    if (resume === start + 1) return { start, did, resume: undefined };
    // Only a clause-opening auxiliary can take an intervening subject.
    const fronted = did && c.at(left) === 'which' && c.boundary(left - 1);
    if (fronted || ((did || isBe(word)) && c.chain(start, (j) => j === i)?.resume)) return { start, did, resume };
    break;
  }
}

function nextPredicate(c: Sentence, first: number, evidence: Evidence[][]) {
  for (let j = first + 1; !c.boundary(j); j++) {
    if (/^(?:and|or|but|when|while|before|after|because|if|that|who|which|until|as|to)$/.test(c.at(j))) break;
    if (determiner(c.at(j - 1))) continue;
    if (isBe(c.at(j)) || c.has('finite', j) || c.has('pastOnly', j)) return 'lexicon: ' + c.at(j);
    const finite = evidence[j]?.find((e) => /^(?:VBD|VBZ)$/.test(e.pos));
    if (finite && !evidence[j].some((e) => /^NN/.test(e.pos))) return finite.source + ': ' + finite.pos;
    if (j > first + 1 && c.at(j).endsWith('ed') && c.participle(j) && c.boundary(j + 1))
      return 'suffix: final past form after object';
  }
}

function nominalEnd(c: Sentence, first: number) {
  let end = first;
  while (
    end < first + 6 &&
    !c.boundary(end + 1) &&
    !words.boundary.has(c.at(end + 1)) &&
    !words.objectStop.has(c.at(end + 1)) &&
    !c.at(end + 1).endsWith('ly')
  )
    end++;
  return end;
}

export function used(p: Passage, cue: Cue, evidence: Evidence[][]): Reading[] {
  const c = new Sentence(p.tokens[cue.sentence]);
  const i = cue.i;
  const reading = (sense: string, conceptId: string | null = null): Reading => ({
    sense,
    conceptId,
    support: [],
    against: [],
  });
  const instrument = reading('instrument');
  if (c.at(i + 1) !== 'to') {
    // A local object can separate lexical use from a purpose infinitive.
    for (let j = i + 2; j <= i + 8 && !c.boundary(j - 1); j++) {
      if (
        c.at(j) === 'to' &&
        objectAfter(c, i) !== null &&
        (c.base(j + 1) || evidence[j + 1]?.some((e) => e.pos === 'VB'))
      ) {
        instrument.support.push('complement: use takes an object before the purpose infinitive');
        return [instrument];
      }
      if (words.boundary.has(c.at(j))) break;
    }
    return [];
  }

  const habit = reading('habit', 'used-to');
  const familiar = reading('familiarity', 'be-used-to');
  const passive = reading('function');
  const relative = reading('relative');
  const readings = [habit, familiar, passive, relative, instrument];
  const first = i + 2;
  const word = c.at(first);
  // Sentence.left stops after relative pronouns, including a question-initial which or who.
  let left = c.left(i);
  if (c.boundary(left - 2) && /^(?:which|who)$/.test(c.at(left - 1))) left--;
  // A split clitic is punctuation to Sentence.left but can still govern used.
  if (/^'(m|s|re)$/.test(c.at(left - 1))) left--;
  const aux = auxiliary(c, i, left);
  const base = evidence[first]?.find((e) => e.pos === 'VB');
  const infinitive = c.base(first) || !!base;
  const lexical = c.base(first) ? 'lexicon: base form' : base ? base.source + ': VB' : 'unknown: complement';
  let subject = i - 1;
  while (subject >= left && modifier(c, subject)) subject--;

  if (aux && !aux.did && c.at(i) === 'used') {
    const { start, resume } = aux;
    habit.against.push('auxiliary: be governs used');
    if (infinitive) passive.support.push(lexical, 'auxiliary: passive be governs used with infinitival to');
    const short = /^(?:it|this|that|them|him|you|us|me)$/.test(word) || word.endsWith('ing');
    const noun = evidence[first]?.find((e) => /^NN/.test(e.pos));
    const nominal = determiner(word) || words.usualCondition.has(word) || c.has('conditions', first) || noun;
    if (short || (nominal && !infinitive && !words.functionVerb.has(word))) {
      familiar.support.push('complement: be governs used with prepositional to and a nominal complement');
      if (noun) familiar.support.push(noun.source + ': ' + noun.pos);
      familiar.form = {
        start,
        resume,
        end: short ? first : nominalEnd(c, first),
        question: resume !== undefined,
        negative: c.negated(start, i),
      };
      passive.against.push('complement: prepositional to');
    }
    return readings;
  }

  if (subject < left || (!aux && (c.at(i) === 'use' || words.habitBlocker.has(c.at(subject))))) return readings;
  if (
    aux?.did &&
    aux.resume !== undefined &&
    /^(?:which|what)$/.test(c.at(left)) &&
    (aux.start > left + 1 || objectAfter(c, first) !== null)
  ) {
    instrument.support.push('construction: fronted object of use before inverted did');
    habit.against.push(...instrument.support);
  }
  if (
    !aux &&
    subject > left &&
    ((pronoun(c.at(subject)) && !words.subjectLead.has(c.at(subject - 1))) ||
      /^(?:which|whom)$/.test(c.at(subject - 1)))
  ) {
    instrument.support.push('complement: object gap before subject of used');
    habit.against.push(...instrument.support);
  }
  if (!aux) {
    const finite = nextPredicate(c, first, evidence);
    if (finite) {
      relative.support.push(finite, 'predicate: another finite verb follows the infinitival phrase');
      habit.against.push(...relative.support);
    }
  }
  habit.support.push(lexical);
  if (infinitive) {
    habit.support.push(
      aux ? 'auxiliary: did governs use with infinitival to' : 'subject: subject precedes used with infinitival to',
    );
    habit.form = {
      start: i,
      end: first,
      question: aux?.resume !== undefined,
      negative: c.negated(aux?.start ?? subject, i),
    };
  }
  return readings;
}
