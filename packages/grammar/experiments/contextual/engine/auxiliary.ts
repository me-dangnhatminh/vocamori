import { determiner, isBe, isProgressive, pronoun } from '../../../src/tokens.ts';
import { Candidate, Sentence, words } from './context.ts';

function hasModal(c: Sentence, i: number) {
  for (let j = i - 1; j >= c.left(i); j--) {
    if (c.at(j) === 'to' && j < i - 1 && !words.modifier.has(c.at(j + 1))) break;
    if (words.nonPerfectAuxiliary.has(c.at(j)) || /^(?:cannot|won't|mustn't|mightn't|shall)$/.test(c.at(j)))
      return true;
    if (isBe(c.at(j)) || c.participle(j)) break;
  }
  return false;
}

export function perfect(x: Candidate) {
  const { c, i, id } = x;
  const continuous = id === 'present-perfect-continuous';
  if (hasModal(c, i)) return x.reject('have is governed by a modal, do or infinitival to', 'modal');
  const pred = c.chain(i, (j) => c.participle(j));
  if (!pred) return x.reject('no participle after auxiliary or inverted subject', 'possession');
  const { verb, resume } = pred;
  const form = c.at(verb),
    next = c.at(verb + 1),
    tail = c.skipModifiers(verb + 1);
  const explicit = determiner(next) || pronoun(next) || words.objectPronoun.has(next);
  const bare =
    !explicit &&
    !c.boundary(verb + 1) &&
    !words.boundary.has(next) &&
    !next.endsWith('ly') &&
    !/^(?:home|abroad|before|alone)$/.test(next);
  const modified = verb > (resume ?? i + 1);
  const property =
    words.attributive.has(form) ||
    c.has('properties', verb) ||
    (!words.participle.has(form) && form.endsWith('ed') && next.endsWith('s'));
  if (c.dep(verb) === 'amod' || c.pos(verb) === 'ADJ') x.syntax(verb, 'possession', ['perfect']);
  else if (c.tag(verb) === 'VBN') x.syntax(verb, 'perfect', ['possession']);
  if (c.at(i) === "'s" && form !== 'been' && !words.contractedPerfect.has(form) && !modified && !explicit)
    return x.reject('contracted is or has before adjective or passive', 'state');
  if (
    bare &&
    !modified &&
    (property || c.dep(verb) === 'amod' || (c.pos(verb) === 'ADJ' && c.nominal(verb + 1))) &&
    !/^(?:before|already|twice|once)$/.test(c.at(verb + 2))
  )
    return x.reject('participle can modify a bare noun after possessive have', 'possession');
  const nominal =
    c.has('nominalSubject', resume ? resume - 1 : i - 1) ||
    c.nominal(tail) ||
    (/^(?:attr|xcomp|ccomp)$/.test(c.dep(tail) ?? '') && c.dep(verb) !== 'aux');
  const ongoing =
    form === 'been' &&
    !nominal &&
    (isProgressive(c.at(tail)) || c.tag(tail) === 'VBG' || (c.at(tail) === 'building' && determiner(c.at(tail + 1))));
  if (form === 'been') x.syntax(tail, ongoing ? 'progressive' : 'perfect', [ongoing ? 'perfect' : 'progressive']);
  if (continuous !== ongoing)
    return x.reject(
      ongoing ? 'been introduces an ongoing process' : 'no verbal -ing complement of been',
      ongoing ? 'progressive' : 'perfect',
    );
  let end = verb;
  if (
    ongoing ||
    (form === 'been' && c.participle(tail) && !words.predicateAdjective.has(c.at(tail)) && !c.has('quality', tail))
  )
    end = tail;
  return x.choose(
    ongoing ? 'auxiliary + been with verbal -ing' : 'present auxiliary with participial predicate',
    i,
    end,
    ongoing ? 'through verbal -ing' : 'through final participle, excluding state complement',
    { resume, negative: c.negated(i, end), question: !!resume || (!!c.wh(i) && c.tokens.at(-1)?.word === '?') },
  );
}

export function passive(x: Candidate) {
  const { c, i } = x;
  const pred = c.chain(i, (j) => c.at(j) === 'be');
  if (!pred) return x.reject('no bare be governed by modal', 'active');
  const end = c.skipModifiers(pred.verb + 1),
    form = c.at(end);
  if (!c.participle(end)) return x.reject('be lacks a past participle', 'state');
  if (c.dep(pred.verb) === 'auxpass') x.syntax(pred.verb, 'passive', ['state']);
  if (words.nonPassive.has(form) || c.has('quality', end)) {
    if (c.at(end + 1) !== 'by' || c.boundary(end + 2))
      return x.reject('state or intransitive reading lacks an agent', 'state');
  }
  if (form === 'used' && c.at(end + 1) === 'to' && !c.base(end + 2))
    return x.reject('accustomed to a nominal complement', 'state');
  return x.choose('modal governs be and a passive participle', i, end, 'modal through V3', {
    resume: pred.resume,
    negative: c.negated(i, end),
    question: !!pred.resume,
  });
}

export function familiar(x: Candidate) {
  const { c, i } = x;
  const pred = c.chain(i, (j) => c.at(j) === 'used' && c.at(j + 1) === 'to');
  if (!pred) return x.reject('no used to complement of be');
  const first = pred.verb + 2,
    word = c.at(first);
  const nominal = determiner(word) || words.usualCondition.has(word) || c.has('conditions', first) || c.nominal(first);
  const short = /^(?:it|this|that|them|him|you|us|me)$/.test(word) || word.endsWith('ing');
  if (c.tag(first) === 'VB') x.syntax(first, 'instrument', ['familiarity']);
  if (c.nominal(first)) x.syntax(first, 'familiarity', ['instrument']);
  if (!short && (c.base(first) || !nominal || words.functionVerb.has(word)))
    return x.reject('infinitive indicating function or unclear complement', 'instrument');
  let end = first;
  if (!short)
    while (
      end < first + 6 &&
      !c.boundary(end + 1) &&
      !words.boundary.has(c.at(end + 1)) &&
      !words.objectStop.has(c.at(end + 1)) &&
      !c.at(end + 1).endsWith('ly')
    )
      end++;
  return x.choose(
    'be + used + prepositional to with nominal complement',
    i,
    end,
    'be through pronoun, noun phrase or gerund',
    { resume: pred.resume, negative: c.negated(i, pred.verb), question: !!pred.resume },
  );
}

export function habit(x: Candidate) {
  const { c, i } = x;
  if (c.at(i + 1) !== 'to' || !c.base(i + 2)) return x.reject('missing infinitive after use(d)', 'familiarity');
  x.syntax(i + 2, 'habit', ['familiarity']);
  const left = c.left(i);
  let subject = i - 1;
  while (
    subject >= left &&
    (words.modifier.has(c.at(subject)) ||
      words.degree.has(c.at(subject)) ||
      c.at(subject) === 'most' ||
      c.at(subject).endsWith('ly'))
  )
    subject--;
  const prev = c.at(subject);
  let did = subject;
  while (did >= left && !/^did(?:n't)?$/.test(c.at(did))) did--;
  const question = did >= left && did < subject;
  if (c.at(i) === 'use' && did < left) return x.reject('bare use without did', 'instrument');
  if (c.at(i) === 'used' && (subject < left || isBe(prev) || words.habitBlocker.has(prev)))
    return x.reject('used follows be, get or have', 'instrument');
  if (/^(?:acl|relcl|amod)$/.test(c.dep(i) ?? '')) {
    x.syntax(i, 'relative', ['habit']);
    return x.reject('used modifies a noun', 'relative');
  }
  if (
    question &&
    /^(?:which|what)$/.test(c.at(left)) &&
    (did > left + 1 || determiner(c.at(i + 3)) || words.objectPronoun.has(c.at(i + 3)))
  )
    return x.reject('fronted tool or already filled infinitive object', 'instrument');
  if (!question && did < left) {
    if (words.instrument.has(prev) || c.has('instrument', subject))
      return x.reject('potential tool head before used', 'instrument');
    if (
      (pronoun(prev) && subject > left && !words.subjectLead.has(c.at(subject - 1))) ||
      /^(?:which|whom)$/.test(c.at(subject - 1))
    )
      return x.reject('potential object gap in relative clause', 'relative');
    for (let j = i + 3; j < i + 12 && !c.boundary(j); j++) {
      if (/^(?:and|but|when|while|before|after|because|if|that|who|which|until)$/.test(c.at(j))) break;
      if (c.has('finite', j) || isBe(c.at(j)) || (/^(?:VBD|VBZ|VBP)$/.test(c.tag(j) ?? '') && c.dep(j) === 'ROOT'))
        return x.reject('another finite predicate after infinitive', 'relative');
    }
  }
  return x.choose(
    'past used or did + use with infinitive, no competing predicate',
    i,
    i + 2,
    'use(d) through base verb, excluding did',
    { question, negative: c.negated(Math.max(left, subject - 1), i) || (did >= left && c.negated(did, i)) },
  );
}
