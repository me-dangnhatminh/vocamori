import { determiner, isBe, isProgressive, pronoun } from '../../../src/tokens.ts';
import { type Sentence, words } from '../../contextual/engine/context.ts';
import { child, Cue, lexicon, modifier, objectAfter, skip, subjectBefore } from './roles.ts';

function governed(c: Sentence, i: number) {
  for (let j = i - 1; j >= c.left(i); j--) {
    if (c.at(j) === 'to' && j < i - 1 && !modifier(c, j + 1)) break;
    if (words.nonPerfectAuxiliary.has(c.at(j)) || /^(?:cannot|won't|mustn't|mightn't|shall)$/.test(c.at(j))) return j;
    if (isBe(c.at(j)) || c.participle(j)) break;
  }
  return null;
}

function invertedPredicate(c: Sentence, i: number, wh: string) {
  const start = i + 1;
  if (
    c.at(i).startsWith("'") ||
    c.boundary(start) ||
    modifier(c, start) ||
    (c.left(i) !== i && !wh && !lexicon.negativeAdverbs.includes(c.at(i - 1)))
  )
    return;
  const first = c.at(start);
  const questionMark = c.tokens.at(-1)?.word === '?';
  if (pronoun(first)) {
    const verb = skip(c, start + 1);
    if (c.participle(verb)) return { subject: start, verb };
    return;
  }
  for (let j = start + 1; j <= start + 14 && !c.boundary(j - 1); j++) {
    if (/^(?:to|that|which|who|because|but)$/.test(c.at(j)) || isBe(c.at(j))) break;
    if (!c.participle(j)) continue;
    const head = child(c, j, /^nsubj/);
    const parsed = head >= start && head < j && c.dep(i) === 'aux' && c.head(i) === j;
    let subject = j - 1;
    while (subject >= start && modifier(c, subject)) subject--;
    if (subject < start || (subject === start && determiner(first) && !/^(?:this|these|those|that)$/.test(first)))
      continue;
    if (!parsed && !questionMark && !wh && !lexicon.negativeAdverbs.includes(c.at(i - 1))) return;
    if (c.dep(j) === 'amod' && c.nominal(j + 1)) continue;
    return { subject: parsed ? head : subject, verb: j };
  }
}

function identify(x: Cue) {
  const { c, i, roles: r } = x;
  r.governor = governed(c, i);
  r.wh = c.wh(i);
  r.auxiliaries = [i];
  const direct = skip(c, i + 1);
  const inversion = c.participle(direct) ? undefined : invertedPredicate(c, i, r.wh);
  r.inverted = !!inversion;
  const verb = inversion?.verb ?? direct;
  const subject = child(c, verb, /^nsubj/);
  r.subject = inversion?.subject ?? (subject >= 0 && subject < i ? subject : subjectBefore(c, i - 1));
  const negativeFront = lexicon.negativeAdverbs.includes(c.at(i - 1));
  r.question = (r.inverted && !negativeFront) || (c.tokens.at(-1)?.word === '?' && (!!r.wh || r.subject !== null));
  r.negative = negativeFront || c.negated(i, verb);
  if (!c.participle(verb)) return;
  r.verb = r.predicate = verb;
  const tail = skip(c, verb + 1);
  if (c.at(verb) === 'been') {
    if (isProgressive(c.at(tail)) && !c.nominal(tail) && !c.has('nominalSubject', r.subject ?? -1))
      r.complement = 'progressive';
    else if (c.participle(tail) && !words.predicateAdjective.has(c.at(tail)) && !c.has('quality', tail)) {
      r.complement = 'passive';
      r.auxiliaries.push(verb);
      r.predicate = tail;
    } else r.complement = 'state';
  } else r.complement = 'participle';
  r.object = objectAfter(c, r.predicate);
  const linked = c.dep(i) === 'aux' && c.head(i) === r.predicate;
  if (linked) x.syntax(i, 'perfect', ['possession']);
  x.syntax(verb, c.dep(verb) === 'amod' || c.pos(verb) === 'ADJ' ? 'possession' : 'participle', []);
  x.evidence('context', 'perfect', r.inverted ? 'intervening subject' : 'adjacent predicate after modifiers', []);
}

export function selectPerfect(x: Cue, continuous: boolean) {
  identify(x);
  const { c, i, roles: r } = x;
  const verb = r.verb;
  if (r.governor !== null) return x.decline('non-present governor before have', 'modal');
  if (continuous || r.complement === 'progressive') return x.decline('been with verbal -ing', 'progressive');
  if (verb === null || r.subject === null)
    return x.decline('no subject and governed participle in this clause', 'possession', 'role');
  const form = c.at(verb),
    next = c.at(verb + 1);
  const determined = determiner(next) || words.objectPronoun.has(next) || pronoun(next);
  const bare =
    !determined &&
    !c.boundary(verb + 1) &&
    !words.boundary.has(next) &&
    !modifier(c, verb + 1) &&
    !/^(?:home|abroad|alone|twice|once)$/.test(next);
  const temporal = /^(?:before|already|twice|once)$/.test(c.at(verb + 2));
  const linkedObject =
    c.dep(i) === 'aux' &&
    c.head(i) === verb &&
    c.tag(verb) === 'VBN' &&
    r.object !== null &&
    c.head(r.object) === verb &&
    /^(?:dobj|obj)$/.test(c.dep(r.object) ?? '');
  const extendedNominal =
    !c.boundary(verb + 2) &&
    !words.boundary.has(c.at(verb + 2)) &&
    !modifier(c, verb + 2) &&
    !c.has('finite', verb + 2);
  if (linkedObject && r.object !== null) x.syntax(r.object, 'perfect', ['possession']);
  const attribute =
    words.attributive.has(form) ||
    c.has('properties', verb) ||
    (c.dep(verb) === 'amod' && c.nominal(c.head(verb))) ||
    (c.pos(verb) === 'ADJ' && c.nominal(verb + 1));
  const unconfirmed =
    !r.inverted &&
    !isProgressive(next) &&
    !linkedObject &&
    !extendedNominal &&
    !words.participle.has(form) &&
    !c.has('verbs', verb);
  if (bare && (attribute || unconfirmed))
    x.evidence('context', 'possession', 'bare nominal can be headed by possessive have', ['perfect']);
  const modified = verb > (r.inverted ? r.subject + 1 : i + 1) && modifier(c, verb - 1);
  if (c.at(i) === "'s" && form !== 'been' && !determined && !words.contractedPerfect.has(form))
    return x.decline('contracted be or have is unresolved', 'state');
  if (form === 'got' && !modified && !temporal)
    return x.decline('have got may denote possession or obligation', 'possession');
  if (bare && (attribute || unconfirmed) && !modified && !temporal)
    return x.decline('participial modifier of bare noun remains possible', 'possession');

  return x.accept('present auxiliary and participial predicate with a subject');
}
