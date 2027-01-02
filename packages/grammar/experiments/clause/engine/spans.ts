import { determiner, isBe, pronoun, type Span } from '../../../src/tokens.ts';
import { type Sentence, words } from '../../contextual/engine/context.ts';
import { type Cue, modifier, skip } from './roles.ts';

function nominal(c: Sentence, start: number) {
  let end = start - 1;
  for (let j = start; j < start + 14; j++) {
    const w = c.at(j);
    if (((w === '-' && j > start) || (w === '$' && j === start)) && !c.boundary(j + 1)) {
      end = j + 1;
      j++;
      continue;
    }
    if (
      c.boundary(j) ||
      words.boundary.has(w) ||
      words.objectStop.has(w) ||
      modifier(c, j) ||
      /^(?:better|worse|instead|alone|abroad|upstairs|downstairs)$/.test(w)
    )
      break;
    if (
      j > start &&
      (isBe(w) ||
        pronoun(w) ||
        w.endsWith('self') ||
        w.endsWith('selves') ||
        (c.participle(j) && !determiner(c.at(j - 1)) && !c.nominal(j) && !/^(?:amod|compound)$/.test(c.dep(j) ?? '')))
    )
      break;
    end = j;
    if (words.objectPronoun.has(w) && !determiner(w)) break;
  }
  return end;
}

function object(c: Sentence, verb: number) {
  const particle = (j: number) => c.has('particleVerb', verb) && c.has('particles', j);
  const start = verb + (particle(verb + 1) ? 2 : 1);
  let end = nominal(c, start);
  for (let n = 0; n < 8 && end >= start; n++) {
    let j = end + 1;
    const comma = c.at(j) === ',';
    if (comma) j++;
    const join = /^(?:and|or)$/.test(c.at(j));
    if (join) j++;
    if ((!comma && !join) || pronoun(c.at(j)) || (c.base(j) && !c.nominal(j)) || isBe(c.at(j))) break;
    const next = nominal(c, j);
    if (next < j || isBe(c.at(next + 1)) || c.has('finite', j + 1)) break;
    if (!join && !/^(?:,|and|or)$/.test(c.at(next + 1))) break;
    end = next;
  }
  if (
    end >= start &&
    particle(end + 1) &&
    (c.boundary(end + 2) || words.boundary.has(c.at(end + 2)) || modifier(c, end + 2))
  )
    end++;
  return end;
}

function clause(c: Sentence, verb: number) {
  const start = verb + 1;
  for (let j = start + 1; j <= start + 14 && !c.boundary(j); j++) {
    if (isBe(c.at(j))) {
      if (c.has('questionWords', start) && c.boundary(j + 1)) return j;
      const predicate = skip(c, j + 1);
      if (c.boundary(predicate)) return null;
      return determiner(c.at(predicate)) ? nominal(c, predicate) : predicate;
    }
    if (/^(?:VBP|VBZ|VBD)$/.test(c.tag(j) ?? '') || c.has('finite', j)) return object(c, j);
  }
  return null;
}

export function build(x: Cue): { spans: Span[]; boundary: string } | undefined {
  const { c, i, roles: r } = x;
  const { verb, predicate } = r;
  if (verb === null) return;
  if (x.id === 'present-perfect') {
    if (predicate === null) return;
    if (r.inverted) {
      let resume = verb;
      while (resume > i + 2 && modifier(c, resume - 1)) resume--;
      return {
        spans: [c.span(i), c.span(resume, predicate)],
        boundary: 'auxiliary and predicate excluding inverted subject',
      };
    }
    return { spans: [c.span(i, predicate)], boundary: 'auxiliary through participle including intervening modifiers' };
  }
  let start = c.at(i - 1) === 'not' ? i - 1 : i;
  if (
    (c.at(start - 2) === 'in' && c.at(start - 1) === 'order') ||
    (c.at(start - 2) === 'so' && c.at(start - 1) === 'as')
  )
    start -= 2;
  let end = r.complement === 'clause' ? clause(c, verb) : object(c, verb);
  if (
    end !== null &&
    r.complement === 'passive' &&
    c.has('particles', end + 1) &&
    (c.boundary(end + 2) || words.boundary.has(c.at(end + 2)))
  )
    end++;
  if (
    end === null ||
    end < verb ||
    (predicate !== null && predicate > verb && end >= predicate) ||
    (end > verb && /^(?:a|an|the|my|your|its|our|their|his)$/.test(c.at(end)))
  )
    return;
  return {
    spans: [c.span(start, end)],
    boundary:
      r.complement === 'clause'
        ? 'through embedded predicate'
        : 'through particle and coordinated object, excluding modifiers',
  };
}
