import { determiner, isBe, pronoun } from '../../../src/tokens.ts';
import { Candidate, Sentence, words } from './context.ts';

export function degree(x: Candidate) {
  const { c, i } = x;
  const adj = c.at(i + 1);
  if (c.boundary(i + 1) || words.boundary.has(adj)) return x.reject('missing quality or degree', 'addition');
  if (/^(?:many|few|much|little|often)$/.test(adj)) return x.reject('quantity expression', 'quantity');
  if (c.has('willing', i + 1) || /^(?:only|all)$/.test(c.at(i - 1)))
    return x.reject('intensifier can express willingness', 'willingness');
  let to = i + 2;
  if (c.at(to) === 'for') {
    to += 2;
    while (to < i + 10 && !c.boundary(to) && c.at(to) !== 'to') to++;
  }
  if (c.at(to) !== 'to' || !c.base(to + 1)) return x.reject('no infinitive following degree', 'addition');
  x.syntax(to + 1, 'excess', ['addition']);
  let j = i - 1;
  while (words.modifier.has(c.at(j)) || c.at(j).endsWith('ly')) j--;
  return x.choose(
    'degree with optional for phrase and infinitive',
    i,
    to + 1,
    'too through infinitive, excluding external negation',
    { negative: c.negated(j, i), question: c.tokens.at(-1)?.word === '?' },
  );
}

function nominalEnd(c: Sentence, from: number) {
  let end = from - 1;
  for (let j = from; j <= from + 7 && !c.boundary(j); j++) {
    const w = c.at(j);
    if (
      words.boundary.has(w) ||
      words.objectStop.has(w) ||
      w.endsWith('ly') ||
      /^(?:better|worse|instead|alone|abroad|upstairs|downstairs)$/.test(w)
    )
      break;
    if (j > from && (w.endsWith('self') || w.endsWith('selves') || isBe(w) || pronoun(w))) break;
    end = j;
    if (
      (words.objectPronoun.has(w) && !determiner(w)) ||
      (w === 'her' && (c.boundary(j + 1) || /^(?:better|well)$/.test(c.at(j + 1)) || c.at(j + 1).endsWith('ly')))
    )
      break;
  }
  return end;
}

function objectEnd(c: Sentence, verb: number) {
  const particle = (j: number) => c.has('particleVerb', verb) && c.has('particles', j);
  const from = verb + (particle(verb + 1) ? 2 : 1);
  let end = nominalEnd(c, from);
  // A following conjunction may also start a second predicate or clause.
  for (let n = 0; n < 5 && end >= from; n++) {
    let start = end + 1;
    const comma = c.at(start) === ',';
    if (comma) start++;
    const join = /^(?:and|or)$/.test(c.at(start));
    if (join) start++;
    if (
      (!join && !comma) ||
      c.boundary(start) ||
      pronoun(c.at(start)) ||
      (c.base(start) && !c.nominal(start)) ||
      isBe(c.at(start))
    )
      break;
    const next = nominalEnd(c, start);
    if (next < start || isBe(c.at(next + 1)) || c.has('finite', start + 1)) break;
    if (!join && !/^(?:,|and|or)$/.test(c.at(next + 1))) break;
    end = next;
  }
  if (
    particle(end + 1) &&
    end >= from &&
    (c.boundary(end + 2) || words.boundary.has(c.at(end + 2)) || c.at(end + 2).endsWith('ly'))
  )
    end++;
  return end;
}

export function purpose(x: Candidate) {
  const { c, i } = x;
  const verb = i + 1;
  if (!c.base(verb)) return x.reject('no supported base verb after to', 'destination');
  if (c.tag(verb) === 'VB') x.syntax(verb, 'goal', ['destination']);
  const negative = c.at(i - 1) === 'not',
    prefix = negative ? i - 1 : i;
  const explicit =
    (c.at(prefix - 2) === 'in' && c.at(prefix - 1) === 'order') ||
    (c.at(prefix - 2) === 'so' && c.at(prefix - 1) === 'as');
  const end = objectEnd(c, verb);
  const fronted = c.boundary(prefix - 1) && c.at(end + 1) === ',' && !c.boundary(end + 2);
  if (!explicit && !fronted) {
    if (c.has('questionWords', prefix - 1) || /^(?:use|used|uses)$/.test(c.at(prefix - 1)))
      return x.reject('embedded question or use(d) to', 'complement');
    let action = -1;
    for (let j = prefix - 1; j >= prefix - 14 && !c.boundary(j); j--) {
      const w = c.at(j);
      if (/^(?:use|used|uses)$/.test(w) && j < prefix - 1) {
        action = j;
        break;
      }
      if (
        /^(?:next|first|last|only)$/.test(c.at(j - 1)) ||
        words.complement.has(w) ||
        words.nonPurpose.has(w) ||
        c.has('nonGoal', j) ||
        c.has('questionWords', j) ||
        /^(?:and|but|that|which|who|whose|whether)$/.test(w)
      )
        return x.reject('nearer governor selects a complement or begins another clause', 'complement');
      if (
        words.purposeAction.has(w) ||
        c.has('motion', j) ||
        (c.head(verb) === j && c.dep(verb) === 'advcl' && c.pos(j) === 'VERB')
      ) {
        action = j;
        break;
      }
    }
    if (action < 0) return x.reject('no supported main action for a purpose adjunct');
    if (/^(?:come|came|comes|got|grew)$/.test(c.at(action)) && c.has('stative', verb))
      return x.reject('change into a state', 'complement');
    if (/^(?:acl|relcl)$/.test(c.dep(verb) ?? '') && c.head(verb) > action) {
      x.syntax(verb, 'relative', ['goal']);
      return x.reject('infinitive modifies an intervening noun', 'relative');
    }
    if (c.dep(verb) === 'advcl') x.syntax(verb, 'goal', ['relative', 'complement']);
    x.evidence('lexicon', 'goal', 'matrix action ' + c.at(action), ['destination']);
  }
  return x.choose(
    explicit
      ? 'explicit purpose marker'
      : fronted
        ? 'fronted infinitive before a main clause'
        : 'infinitive modifying main action',
    explicit ? prefix - 2 : prefix,
    end,
    'purpose marker through verb, particles and coordinated direct object, excluding adjuncts',
    { negative },
  );
}
