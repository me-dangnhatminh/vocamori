import { type Context, type Match, determiner, isBe, isProgressive, isWord, pronoun } from './tokens.ts';

function existential(c: Context, i: number) {
  const before = c.at(i - 1);
  const after = c.at(i + 1);
  const inverted =
    isBe(before) && (c.boundary(i - 2) || /^(?:why|when|how|many|much|else|still|or|and)$/.test(c.at(i - 2)));
  if (!inverted && (!isBe(after) || (!c.boundary(i - 1) && !c.lex.clauseLead.has(before)))) return;
  const start = inverted ? i - 1 : i;
  const next = c.skipModifiers(start + 2);
  const noun = c.at(next);
  if (!isWord(noun) || (pronoun(noun) && !c.lex.existentialNoun.has(noun)) || c.lex.locative.has(noun)) return;
  if (!determiner(noun) && !c.lex.existentialNoun.has(noun) && !noun.endsWith('s') && !c.at(next + 1).endsWith('s'))
    return;
  return c.match(start, start + 1);
}

function perfect(c: Context, i: number, continuous: boolean) {
  if (
    c.lex.nonPerfectAuxiliary.has(c.at(i - 1)) ||
    (pronoun(c.at(i - 1)) && c.lex.nonPerfectAuxiliary.has(c.at(i - 2)))
  )
    return;
  if (c.at(i) === "'s" && c.at(i - 1) === 'there' && c.at(i + 1) !== 'been') return;
  const pred = c.predicate(i, (j) => c.participle(j));
  if (!pred) return;
  const { start, verb } = pred;
  const form = c.at(verb);
  const tail = c.skipModifiers(verb + 1);
  if (continuous) {
    if (form === 'been' && isProgressive(c.at(tail))) return c.auxiliary(i, start, tail);
    return;
  }
  // 's + regular participle can be a passive ("it's installed") or an adjective.
  if (c.at(i) === "'s" && form !== 'been' && !c.lex.contractedPerfect.has(form) && verb === start) return;
  const next = c.at(verb + 1);
  if (
    c.lex.attributive.has(form) &&
    isWord(next) &&
    !pronoun(next) &&
    !determiner(next) &&
    !c.lex.boundary.has(next) &&
    !/^(?:me|him|them|us|home)$/.test(next)
  )
    return;
  let end = verb;
  if (form === 'been' && c.participle(tail) && !c.lex.predicateAdjective.has(c.at(tail))) end = tail;
  return c.auxiliary(i, start, end);
}

function asTime(c: Context, i: number) {
  if (c.lex.comparisonLead.has(c.at(i - 1))) return;
  const subject = c.at(i + 1);
  if (!isWord(subject) || c.lex.nonTemporal.has(subject)) return;
  let temporal = false;
  let j = i + 2;
  for (; j <= i + 20 && !c.boundary(j); j++) {
    const w = c.at(j);
    if (c.lex.nonTemporalVerb.has(w)) return;
    if (j === i + 2 && determiner(subject)) continue;
    if (c.lex.timeVerb.has(w) || (isBe(c.at(j - 1)) && isProgressive(w))) temporal = true;
  }
  if (temporal && c.boundary(j) && (i > 0 || /^[,:]$/.test(c.at(j)))) return c.match(i, j - 1);
}

function turnChange(c: Context, i: number) {
  let end = i + 1;
  while (c.lex.degree.has(c.at(end)) || c.lex.modifier.has(c.at(end))) {
    if (c.lex.state.has(c.at(end)) && !c.lex.state.has(c.at(end + 1))) break;
    end++;
  }
  if (!c.lex.state.has(c.at(end))) return;
  const next = c.at(end + 1);
  if (isWord(next) && !c.lex.boundary.has(next) && !next.endsWith('ly') && !c.lex.adjunct.has(next)) return;
  return c.match(i, end);
}

// Keep an immediate object, stopping at adjuncts rather than swallowing the remainder of the sentence.
function objectEnd(c: Context, verb: number) {
  let end = verb;
  while (end < verb + 6 && !c.boundary(end + 1)) {
    const word = c.at(end + 1);
    if (c.lex.boundary.has(word) || word.endsWith('ly') || c.lex.objectStop.has(word)) break;
    end++;
    if (c.lex.objectPronoun.has(word) && !determiner(word)) break;
  }
  return end;
}

function purpose(c: Context, i: number) {
  const verb = c.at(i + 1);
  if (!c.lex.base.has(verb)) return;
  let start = i;
  const prefix = c.at(i - 1) === 'not' ? i - 1 : i;
  if (
    (c.at(prefix - 2) === 'in' && c.at(prefix - 1) === 'order') ||
    (c.at(prefix - 2) === 'so' && c.at(prefix - 1) === 'as')
  ) {
    start = prefix - 2;
  } else {
    let action = false;
    let j = i - 1;
    for (; j >= i - 12 && !c.boundary(j); j--) {
      const word = c.at(j);
      if (c.lex.complement.has(word) || c.lex.nonPurpose.has(word)) return;
      if (c.lex.purposeAction.has(word)) {
        if (j === i - 1 && /^(?:use|used|uses)$/.test(word)) return;
        action = true;
        break;
      }
    }
    // A fronted infinitive needs a following main clause. Ignore headings and sentence fragments.
    if (!action && !(j === i - 1 && c.at(objectEnd(c, i + 1) + 1) === ',')) return;
  }
  return c.match(start, objectEnd(c, i + 1));
}

function contrast(c: Context, i: number) {
  const w = c.at(i);
  const prev = c.at(i - 1);
  const next = c.at(i + 1);
  if (w === 'spite') return prev === 'in' && next === 'of' && !c.boundary(i + 2) ? c.match(i - 1, i + 1) : undefined;
  if (w === 'however' || w === 'nevertheless' || w === 'nonetheless' || w === 'still') {
    if ((next === ',' || next === ';') && c.boundary(i - 1)) return c.match(i);
    if (w === 'however' && prev === ',' && c.boundary(i + 1)) return c.match(i);
    return;
  }
  if (c.boundary(i + 1)) return;
  if (w === 'though' && prev === 'even') return c.match(i - 1, i);
  if (w === 'yet' && ((!c.boundary(i - 1) && !/^(?:and|but)$/.test(prev)) || c.lex.temporalYet.has(next))) return;
  if (w === 'but' && c.lex.exceptiveBut.has(prev)) return;
  if (w === 'while') {
    const left = c.tokens.slice(Math.max(0, i - 10), i).map((t) => t.word);
    if (!left.some((word) => c.lex.preference.has(word))) return;
  }
  return c.match(i);
}

function manner(c: Context, i: number) {
  if (c.at(i + 1) !== 'way' || /^(?:by|all|on|along|out)$/.test(c.at(i - 1))) return;
  const end = c.at(i + 2) === 'in' && c.at(i + 3) === 'which' ? i + 3 : c.at(i + 2) === 'that' ? i + 2 : i + 1;
  const subject = c.at(end + 1);
  if (c.boundary(end + 2) || !isWord(subject) || c.lex.boundary.has(subject) || c.lex.path.has(subject)) return;
  return c.match(i, end);
}

function usedTo(c: Context, i: number) {
  const prev = c.at(i - 1);
  if (c.at(i + 1) !== 'to' || !c.lex.base.has(c.at(i + 2))) return;
  if (c.at(i) === 'use') {
    if (
      prev !== "didn't" &&
      !(prev === 'not' && c.at(i - 2) === 'did') &&
      !(pronoun(prev) && /^(?:did|didn't)$/.test(c.at(i - 2)))
    )
      return;
  } else {
    let j = i - 1;
    while (c.lex.modifier.has(c.at(j)) || c.at(j).endsWith('ly')) j--;
    if (!isWord(c.at(j)) || isBe(c.at(j)) || c.lex.habitBlocker.has(c.at(j))) return;
    if (!pronoun(c.at(j)) && c.at(j) !== 'who' && !determiner(c.at(j - 1)) && !c.boundary(j - 1)) return;
    if (pronoun(c.at(j)) && !c.boundary(j - 1) && !c.lex.subjectLead.has(c.at(j - 1))) return;
    if (!pronoun(c.at(j)) && c.lex.instrument.has(c.at(j))) return;
  }
  return c.match(i, i + 2);
}

function accustomed(c: Context, i: number) {
  const pred = c.predicate(i, (j) => c.at(j) === 'used' && c.at(j + 1) === 'to');
  if (!pred) return;
  const next = pred.verb + 2;
  const word = c.at(next);
  if (!isWord(word) || c.lex.base.has(word) || c.lex.functionVerb.has(word)) return;
  if (c.lex.boundary.has(word) && word !== 'that') return;
  if (/^(?:it|this|that|them|him|you|us|me)$/.test(word) || word.endsWith('ing'))
    return c.auxiliary(i, pred.start, next);
  const end = objectEnd(c, next);
  if (end >= next && (determiner(word) || c.lex.usualCondition.has(word))) return c.auxiliary(i, pred.start, end);
}

function modalPassive(c: Context, i: number) {
  const pred = c.predicate(i, (j) => c.at(j) === 'be');
  if (!pred) return;
  const end = c.skipModifiers(pred.verb + 1);
  const form = c.at(end);
  if (!c.participle(end) || c.lex.nonPassive.has(form)) return;
  if (form === 'used' && c.at(end + 1) === 'to' && !c.lex.base.has(c.at(end + 2))) return;
  return c.auxiliary(i, pred.start, end);
}

function tooTo(c: Context, i: number) {
  const degree = c.at(i + 1);
  if (!isWord(degree) || c.lex.boundary.has(degree) || /^(?:many|few|much|little|often)$/.test(degree)) return;
  let j = i + 2;
  if (c.at(j) === 'for') {
    j += 2;
    while (!c.boundary(j) && j <= i + 7 && c.at(j) !== 'to') j++;
  }
  if (c.at(j) === 'to' && c.lex.base.has(c.at(j + 1))) return c.match(i, j + 1);
}

export const detectors: Record<string, (c: Context, i: number) => Match | undefined> = {
  existential,
  'present-perfect': (c, i) => perfect(c, i, false),
  'present-perfect-continuous': (c, i) => perfect(c, i, true),
  'turn-change': turnChange,
  'as-time': asTime,
  purpose,
  contrast,
  manner,
  'used-to': usedTo,
  'be-used-to': accustomed,
  'modal-passive': modalPassive,
  'too-to': tooTo,
};
