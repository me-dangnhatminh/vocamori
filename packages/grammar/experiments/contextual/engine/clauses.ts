import { determiner, isBe, isProgressive, pronoun } from '../../../src/tokens.ts';
import { Candidate, words } from './context.ts';

export function existence(x: Candidate) {
  const { c, i } = x;
  const before = c.at(i - 1);
  const inverted =
    isBe(before) && (c.boundary(i - 2) || /^(?:why|when|how|many|much|else|still|or|and)$/.test(c.at(i - 2)));
  if (!inverted && !isBe(c.at(i + 1))) return x.reject('no adjacent finite be', 'location');
  const start = inverted ? i - 1 : i;
  const next = c.skipModifiers(start + 2),
    noun = c.at(next);
  if (c.tag(i) === 'EX') x.syntax(i, 'existence', ['location']);
  if (!inverted && !c.boundary(i - 1) && !words.clauseLead.has(before)) {
    const first = c.left(i);
    if (
      /^(?:in|at|over|right|from|out|up|down|back|around|to|through|near|under|on)$/.test(before) ||
      before.endsWith('ing') ||
      (!/^(?:after|at|before|by|during|in|inside|near|on|outside|under|within)$/.test(c.at(first)) && c.tag(i) !== 'EX')
    )
      return x.reject('there can refer to a place in the preceding phrase', 'location');
  }
  if (c.boundary(next) || words.locative.has(noun) || (pronoun(noun) && !words.existentialNoun.has(noun)))
    return x.reject('locative or personal continuation', 'location');
  let nominal =
    ((determiner(c.at(next + 1)) || words.existentialNoun.has(c.at(next + 1))) && words.degree.has(noun)) ||
    determiner(noun) ||
    words.existentialNoun.has(noun) ||
    noun.endsWith('s') ||
    c.at(next + 1).endsWith('s');
  if (c.tag(i) === 'EX')
    for (let j = next; j < next + 5 && !c.boundary(j); j++) {
      if (c.nominal(j)) {
        nominal = true;
        break;
      }
    }
  if (!nominal) return x.reject('uncertain postverbal noun phrase');
  return x.choose('there with finite be introducing a noun phrase', start, start + 1, 'adjacent there and be', {
    negative: c.negated(start, next) || noun === 'no',
    question: inverted,
  });
}

export function change(x: Candidate) {
  const { c, i } = x;
  const state = (j: number) => words.state.has(c.at(j)) || c.has('change', j) || c.has('colors', j);
  let j = i + 1;
  while (words.degree.has(c.at(j)) || words.modifier.has(c.at(j)) || (c.at(j).endsWith('ly') && !state(j))) {
    if (state(j) && !state(j + 1)) break;
    j++;
  }
  if (words.path.has(c.at(j))) return x.reject('direction after turn', 'direction');
  const adjective = c.pos(i) === 'VERB' && c.pos(j) === 'ADJ' && !c.nominal(j + 1);
  if (adjective) x.syntax(j, 'change', ['direction', 'object']);
  if (!state(j) && !adjective) return x.reject('no predicative quality', 'object');
  const next = c.at(j + 1);
  if (
    !c.boundary(j + 1) &&
    !words.boundary.has(next) &&
    !next.endsWith('ly') &&
    !words.adjunct.has(next) &&
    !words.modifier.has(next) &&
    !determiner(next)
  )
    return x.reject('possible adjective modifying object', 'object');
  return x.choose('predicative quality follows turn', i, j, 'turn through state adjective');
}

export function temporal(x: Candidate) {
  const { c, i } = x;
  if (words.comparisonLead.has(c.at(i - 1)) || words.nonTemporal.has(c.at(i + 1)))
    return x.reject('role, comparison or fixed expression', 'comparison');
  if (c.boundary(i + 1)) return x.reject('no subject', 'role');
  let event = -1,
    end = i + 2;
  for (; end <= i + 24 && !c.boundary(end); end++) {
    const w = c.at(end);
    if (event >= 0 && (pronoun(w) || determiner(w)) && (pronoun(w) || end > event + 1)) {
      const v = c.skipModifiers(end + (pronoun(w) ? 1 : 2));
      if (
        c.has('finite', v) ||
        words.timeVerb.has(c.at(v)) ||
        c.has('events', v) ||
        isBe(c.at(v)) ||
        c.participle(v) ||
        c.tag(v) === 'VBZ'
      )
        break;
    }
    if (words.nonTemporalVerb.has(w) || c.has('report', end) || (isBe(c.at(end - 1)) && c.participle(end)))
      return x.reject('stative, reported or causal clause', 'cause');
    if (end === i + 2 && determiner(c.at(i + 1))) continue;
    if (
      words.timeVerb.has(w) ||
      c.has('events', end) ||
      (isBe(c.at(end - 1)) && isProgressive(w)) ||
      (c.dep(end) === 'advcl' && c.pos(end) === 'VERB' && c.tag(end) === 'VBD' && !c.has('stative', end))
    )
      event = end;
  }
  if (
    event < 0 ||
    end > i + 24 ||
    (c.boundary(i - 1) && c.boundary(end) && !(/^[,:]$/.test(c.at(end)) && !c.boundary(end + 1)))
  )
    return x.reject('missing concurrent event or matrix clause');
  if (c.dep(event) === 'advcl') x.syntax(event, 'simultaneous', ['role']);
  return x.choose(
    'event in an as clause with a separate main clause',
    i,
    end - 1,
    c.boundary(end) ? 'as through clause punctuation (exclusive)' : 'as up to the next subject and predicate',
  );
}

export function manner(x: Candidate) {
  const { c, i } = x;
  if (c.at(i + 1) !== 'way' || /^(?:by|all|on|along|out)$/.test(c.at(i - 1)))
    return x.reject('no manner head or fixed expression', 'idiom');
  const end = c.at(i + 2) === 'in' && c.at(i + 3) === 'which' ? i + 3 : c.at(i + 2) === 'that' ? i + 2 : i + 1;
  const subject = c.at(end + 1);
  if (
    c.boundary(end + 1) ||
    c.boundary(end + 2) ||
    words.boundary.has(subject) ||
    words.path.has(subject) ||
    isBe(subject)
  )
    return x.reject('no following subject and predicate', 'route');
  return x.choose('way introduces a clause about how something happens', i, end, 'include optional relative marker');
}

export function contrast(x: Candidate) {
  const { c, i } = x;
  const w = c.at(i),
    prev = c.at(i - 1),
    next = c.at(i + 1);
  let start = i,
    end = i;
  if (w === 'spite') {
    if (prev !== 'in' || next !== 'of' || c.boundary(i + 2)) return x.reject('incomplete concessive phrase');
    start--;
    end++;
  } else if (/^(?:however|nevertheless|nonetheless|still)$/.test(w)) {
    if (!c.boundary(i - 1) || (!/^([,;])$/.test(next) && !(w === 'however' && prev === ',' && c.boundary(i + 1))))
      return x.reject('no independent connective punctuation', 'time');
  } else {
    if (c.boundary(i + 1)) return x.reject('no following contrast');
    if (w === 'though' && prev === 'even') start--;
    if (w === 'yet') {
      if (c.tag(i) === 'CC') x.syntax(i, 'opposition', ['time']);
      if (
        (words.temporalYet.has(next) && !(c.tag(i) === 'CC' && c.boundary(i - 1) && /^(?:a|an|the)$/.test(next))) ||
        (!c.boundary(i - 1) && !/^(?:and|but)$/.test(prev) && c.tag(i) !== 'CC')
      )
        return x.reject('temporal or additive yet', 'time');
    }
    if (w === 'but' && (words.exceptiveBut.has(prev) || (prev === 'not' && next === 'only')))
      return x.reject('exceptive but', 'exception');
    if (w === 'while' && !c.tokens.slice(Math.max(i - 12, 0), i).some((t) => words.preference.has(t.word)))
      return x.reject('simultaneity remains plausible', 'time');
  }
  return x.choose('discourse connective between opposing ideas', start, end, 'connective only', {
    sense: /^(?:despite|spite|though|although)$/.test(w) ? 'concession' : 'opposition',
  });
}
