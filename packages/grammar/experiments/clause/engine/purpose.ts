import { determiner, isBe, pronoun } from '../../../src/tokens.ts';
import { type Sentence, words } from '../../contextual/engine/context.ts';
import { child, Cue, lexicon, modifier, objectAfter, skip, subjectBefore } from './roles.ts';

function blocked(c: Sentence, j: number) {
  const w = c.at(j);
  return (
    words.complement.has(w) ||
    words.nonPurpose.has(w) ||
    c.has('nonGoal', j) ||
    c.has('questionWords', j) ||
    c.has('quality', j) ||
    w === 'whether' ||
    lexicon.nominalGovernors.includes(w) ||
    lexicon.resultGovernors.includes(w)
  );
}

function action(c: Sentence, j: number) {
  return words.purposeAction.has(c.at(j)) || c.has('motion', j) || c.at(j) === 'using';
}

// Locate a separate finite or imperative clause. This search ignores the shape of the infinitive's object.
function following(c: Sentence, verb: number) {
  for (let j = verb + 1; j <= verb + 30 && c.tokens[j]; j++) {
    if (!/^(?:,|–|—|:)$/.test(c.at(j))) continue;
    let start = j + 1;
    while (/^(?:>|-|then|first|please)$/.test(c.at(start))) start++;
    if (c.boundary(start)) continue;
    if (
      c.base(start) ||
      c.pos(start) === 'VERB' ||
      (determiner(c.at(start + 1)) && !determiner(c.at(start)) && !pronoun(c.at(start)))
    )
      return start;
    for (let k = start + 1; k <= start + 9 && !c.boundary(k); k++) {
      if (
        (pronoun(c.at(start)) && k === start + 1 && !modifier(c, k) && !words.boundary.has(c.at(k))) ||
        action(c, k) ||
        c.base(k) ||
        c.participle(k) ||
        isBe(c.at(k)) ||
        c.has('finite', k) ||
        c.pos(k) === 'VERB'
      )
        return k;
    }
  }
  return null;
}

function preceding(c: Sentence, start: number, verb: number) {
  const head = c.head(verb);
  for (let j = start - 1; j >= Math.max(0, start - 28); j--) {
    const w = c.at(j);
    if (c.boundary(j) || /^(?:and|but|that|who|whose|which|because|if|or)$/.test(w)) break;
    // Destination prepositions can intervene between an action and its goal.
    if (w === 'to' && j < start - 1 && !c.base(skip(c, j + 1))) continue;
    if (/^(?:use|uses|used|using)$/.test(w) && j < start - 1) return j;
    if (blocked(c, j) || isBe(w)) return j;
    if (determiner(c.at(j - 1)) || (c.nominal(j) && c.dep(j) === 'pobj')) continue;
    if (action(c, j) || (head === j && c.dep(verb) === 'advcl' && c.pos(j) === 'VERB')) return j;
  }
  return null;
}

function identify(x: Cue) {
  const { c, i, roles: r } = x;
  const before = c.at(i - 1) === 'not' ? i - 1 : i;
  const explicit =
    (c.at(before - 1) === 'order' && c.at(before - 2) === 'in') ||
    (c.at(before - 1) === 'as' && c.at(before - 2) === 'so');
  const marker = explicit ? before - 2 : before;
  const verb = skip(c, i + 1);
  r.negative = c.negated(before, verb);
  r.question = c.tokens.at(-1)?.word === '?';
  r.wh = c.wh(i);
  if (c.boundary(verb)) return { marker, explicit };
  r.verb = verb;
  r.object = objectAfter(c, verb);
  r.complement =
    lexicon.clausalVerbs.includes(c.at(verb)) &&
    (c.has('questionWords', verb + 1) ||
      c.at(verb + 1) === 'that' ||
      child(c, verb, /^ccomp$/) > verb ||
      c.tokens.slice(verb + 2, verb + 7).some((t) => isBe(t.word)))
      ? 'clause'
      : r.object === null
        ? 'bare'
        : 'nominal';
  if (c.at(verb) === 'be' && c.participle(skip(c, verb + 1))) {
    r.complement = 'passive';
    r.object = null;
  }
  const front = c.boundary(marker - 1);
  const predicate = front ? following(c, verb) : preceding(c, marker, verb);
  r.governor = r.predicate = predicate;
  if (predicate !== null) {
    const subject = child(c, predicate, /^nsubj/);
    r.subject = subject >= 0 ? subject : c.boundary(predicate - 1) ? null : subjectBefore(c, predicate - 1);
    for (let j = predicate - 1; j >= predicate - 5 && !c.boundary(j); j--) {
      if (isBe(c.at(j)) || words.nonPerfectAuxiliary.has(c.at(j)) || /^(?:have|has|had)$/.test(c.at(j)))
        r.auxiliaries.unshift(j);
      else if (!modifier(c, j)) break;
    }
    x.evidence(action(c, predicate) ? 'lexicon' : 'context', 'matrix predicate', c.at(predicate), []);
    x.syntax(predicate, 'matrix predicate', []);
  }
  const relative = /^(?:acl|relcl)$/.test(c.dep(verb) ?? '');
  x.syntax(
    verb,
    relative ? 'relative' : c.dep(verb) === 'advcl' ? 'goal' : 'possible infinitive',
    relative ? ['goal'] : [],
  );
  return { marker, explicit };
}

export function selectPurpose(x: Cue) {
  const { marker, explicit } = identify(x);
  const { c, i, roles: r } = x;
  const { verb, predicate } = r;
  if (verb === null || determiner(c.at(verb)) || pronoun(c.at(verb)))
    return x.decline('no infinitival predicate', 'destination', 'role');
  const front = predicate !== null && predicate > verb;
  const objectCue = determiner(c.at(verb + 1)) || words.objectPronoun.has(c.at(verb + 1));
  const plausible =
    /^[a-z]{2,}$/.test(c.at(verb)) && !/(?:ed|ing|ly)$/.test(c.at(verb)) && !words.boundary.has(c.at(verb));
  if (!c.base(verb) && !(plausible && objectCue))
    return x.decline('insufficient evidence of a base verb', 'destination', 'role');
  if (explicit) return x.accept('explicit goal marker followed by infinitive');
  if (predicate === null) return x.decline('no governing action', 'complement', 'role');
  if (front) return x.accept('fronted infinitive with independent following predicate');
  const governor = c.at(predicate);
  const previous = c.at(marker - 1);
  if (
    c.has('questionWords', marker - 1) ||
    /^(?:whether|only|use|uses|used|using)$/.test(previous) ||
    (blocked(c, predicate) && !/^(?:use|used|uses|using)$/.test(governor)) ||
    isBe(governor)
  )
    return x.decline('selected complement, indirect question, result or use construction', 'complement');
  if (
    (/^(?:get|got|gets)$/.test(governor) && predicate === i - 1) ||
    (/^(?:come|came|comes|got|grew)$/.test(governor) && c.has('stative', verb)) ||
    (governor === 'made' && isBe(c.at(predicate - 1)))
  )
    return x.decline('result, change of state or causative', 'complement');
  if (
    /^(?:too|first|last|only|next)$/.test(c.at(predicate - 1)) ||
    c.tokens.slice(predicate + 1, i).some((t) => t.word === 'too')
  )
    return x.decline('degree or ordinal governs infinitive', 'complement');
  if (
    /^(?:acl|relcl)$/.test(c.dep(verb) ?? '') &&
    c.head(verb) > predicate &&
    c.nominal(c.head(verb)) &&
    (words.instrument.has(c.at(c.head(verb))) || c.has('instrument', c.head(verb)) || !action(c, predicate))
  )
    return x.decline('infinitive modifies intervening noun', 'relative');
  if (
    !action(c, predicate) &&
    !(c.dep(verb) === 'advcl' && c.head(verb) === predicate && c.pos(predicate) === 'VERB' && r.subject !== null)
  )
    return x.decline('no supported action-goal relation', 'complement');
  return x.accept('infinitive expresses a goal of the matrix action');
}
