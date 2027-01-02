import { determiner, isBe, isProgressive, pronoun } from '../../../src/tokens.ts';
import { objectAfter } from '../../clause/engine/roles.ts';
import { Sentence, words } from '../../contextual/engine/context.ts';
import type { Evidence, Form, Reading, Rule } from './types.ts';

function alternatives(
  sense: string,
  conceptId: string,
  form: Form,
  support: Record<string, string | undefined>,
  hints: string[] = [],
): Reading[] {
  return Object.entries(support).map(([name, reason]) => ({
    sense: name,
    conceptId: name === sense ? conceptId : null,
    support: reason ? [reason, ...hints] : hints,
    against: Object.entries(support).flatMap(([other, why]) => (other !== name && why ? [why] : [])),
    ...(name === sense && { form }),
  }));
}

function verb(c: Sentence, i: number, evidence: Evidence[][], allowSuffix = true) {
  const word = c.at(i);
  return (
    isBe(word) ||
    c.base(i) ||
    c.participle(i) ||
    c.has('pastOnly', i) ||
    c.has('finite', i) ||
    c.has('report', i) ||
    c.has('events', i) ||
    words.timeVerb.has(word) ||
    (allowSuffix && /^[a-z]{3,}s$/.test(word) && !words.boundary.has(word)) ||
    evidence[i]?.some((x) => /^VB(D|P|Z)?$/.test(x.pos))
  );
}

// Inspect the predicate slot of a short subject, never an arbitrary verb later in the sentence.
function predicate(c: Sentence, start: number, evidence: Evidence[][], allowSuffix = true) {
  if (c.boundary(start) || words.boundary.has(c.at(start)) || isBe(c.at(start))) return;
  const subject = start + Number(determiner(c.at(start)));
  if (c.boundary(subject)) return;
  const v = c.skipModifiers(subject + 1);
  if (verb(c, v, evidence, allowSuffix)) return v;
}

function relativePredicate(c: Sentence, start: number, evidence: Evidence[][]) {
  const known = predicate(c, start, evidence);
  if (known !== undefined) return known;
  const noun = start + Number(determiner(c.at(start)));
  const v = c.skipModifiers(noun + 1);
  if (c.boundary(v) || words.boundary.has(c.at(v)) || determiner(c.at(v))) return;
  // A personal subject and an overt object, or plural agreement with a
  // determined noun, can license a bare verb missing from the dictionary.
  if (pronoun(c.at(start)) && objectAfter(c, v) !== null) return v;
  if (noun > start && c.at(noun).endsWith('s') && c.boundary(v + 1)) return v;
}

function way(c: Sentence, i: number, evidence: Evidence[][]) {
  const next = c.at(i + 2);
  const explicit = next === 'in' && c.at(i + 3) === 'which';
  const end = i + (explicit ? 3 : next === 'that' ? 2 : 1);
  const idiom = /^(by|all|on|along|out)$/.test(c.at(i - 1)) && 'construction: fixed phrase with the way';
  const relative = relativePredicate(c, end + 1, evidence);
  let route, method;
  if (!idiom && !explicit && /^(to|back|through|towards?)$/.test(next)) {
    if (next !== 'to' || !c.base(i + 3)) route = 'complement: directional phrase after way';
  } else if (!idiom && relative !== undefined) {
    const after = c.at(relative + 1);
    const takesPath = /^(take|takes|took|follow|follows|followed|choose|chooses|chose)$/.test(c.at(relative));
    const gap =
      c.boundary(relative + 1) ||
      words.boundary.has(after) ||
      words.path.has(after) ||
      isBe(after) ||
      after.endsWith('ly');
    if (!explicit && takesPath && gap) route = 'complement: way fills the path object of the relative verb';
    else if (
      explicit ||
      !takesPath ||
      determiner(after) ||
      /^(it|us|him|her|me|them|you)$/.test(after) ||
      evidence[relative + 1]?.some((x) => x.pos.startsWith('NN'))
    ) {
      method = 'predicate: following clause has its own subject and no missing path object';
    }
  }
  const hints = relative === undefined ? [] : evidence[relative]?.map((x) => x.source + ': ' + x.pos);
  return alternatives('method', 'manner', { start: i, end }, { method, route, idiom: idiom || undefined }, hints);
}

function temporal(c: Sentence, i: number, evidence: Evidence[][]) {
  const next = c.at(i + 1);
  const indefinite = next === 'a' || next === 'an';
  const fixed = words.comparisonLead.has(c.at(i - 1)) || (!indefinite && words.nonTemporal.has(next));
  let comparison, source, cause, simultaneous, role;
  let end = i + 1;
  const v = predicate(c, i + 1, evidence);
  if (fixed) comparison = 'construction: fixed or comparative as phrase';
  else if (indefinite && v === undefined && !c.boundary(i + 2))
    role = 'complement: as introduces a noun phrase without a predicate';
  else if (v !== undefined) {
    const word = c.at(v);
    const complement = c.skipModifiers(v + 1);
    const ongoing =
      isBe(word) && (isProgressive(c.at(complement)) || evidence[complement]?.some((x) => x.pos === 'VBG'));
    const event = ongoing || words.timeVerb.has(word) || c.has('events', v);
    const report = c.has('report', v) || /^(say|says|reports?|notes?|states?)$/.test(word);
    const reason =
      c.has('stative', v) ||
      words.nonTemporalVerb.has(word) ||
      (isBe(word) && !ongoing && /^(too|very|unable|not)$/.test(c.at(v + 1)));
    const left = c.left(i);
    const leading = left === i;
    let stop = v + 1;
    let inferred: number | undefined;
    while (stop <= i + 24 && !c.boundary(stop) && !/^(but|as)$/.test(c.at(stop))) {
      // A plural object alone cannot establish an unpunctuated main clause.
      if (
        leading &&
        inferred === undefined &&
        (pronoun(c.at(stop)) || determiner(c.at(stop))) &&
        predicate(c, stop, evidence, false) !== undefined
      )
        inferred = stop;
      stop++;
    }
    if (c.at(stop) !== ',' && inferred !== undefined) stop = inferred;
    const main = predicate(c, leading ? stop + Number(c.at(stop) === ',') : left, evidence);
    if (report) source = 'predicate: as introduces an attributed statement';
    else if (main !== undefined && reason) cause = 'predicate: state or lack supplies a reason for the main clause';
    else if (main !== undefined && stop <= i + 24 && event && !isBe(c.at(main)) && !c.has('stative', main)) {
      simultaneous = 'predicate: event in as clause overlaps an independent action';
      end = stop - 1;
    }
  }
  const hints = v === undefined ? [] : evidence[v]?.map((x) => x.source + ': ' + x.pos);
  return alternatives(
    'simultaneous',
    'as-time',
    { start: i, end },
    { comparison, source, cause, simultaneous, role },
    hints,
  );
}

function hasClause(c: Sentence, start: number, evidence: Evidence[][]) {
  for (let j = start; j < c.tokens.length; j++) if (predicate(c, j, evidence) !== undefined) return true;
  return false;
}

function contrast(c: Sentence, i: number, evidence: Evidence[][], previous?: Sentence) {
  const prev = c.at(i - 1);
  const next = c.at(i + 1);
  const form = { start: i, end: i };
  if (c.at(i) === 'though' && prev === 'as')
    return alternatives('opposition', 'contrast', form, {
      opposition: undefined,
      comparison: 'construction: as though',
    });
  if (c.at(i) !== 'but') return [];
  let exception, restriction, opposition;
  if (words.exceptiveBut.has(prev)) exception = 'construction: exceptive but after a quantifier or negator';
  else if (!c.boundary(i + 1)) {
    const v = predicate(c, i + 1, evidence);
    // After an indefinite singular subject, a bare base such as "walk"
    // cannot by itself establish a finite predicate.
    const clause =
      v !== undefined &&
      (!/^(a|an)$/.test(next) ||
        !c.base(v) ||
        c.has('pastOnly', v) ||
        c.has('finite', v) ||
        evidence[v]?.some((e) => e.pos === 'VBD'));
    // Punctuation can separate coordinated phrases with a shared subject.
    // The tokenizer also puts a semicolon at the end of the previous sentence.
    const continuation = i === 0 || (i === 1 && c.boundary(0));
    if (continuation && previous && hasClause(previous, 0, []) && hasClause(c, i + 1, evidence))
      opposition = 'construction: but connects the preceding sentence to a new clause';
    else if (i > 1 && /^[,”’"']$/.test(prev) && c.tokens.slice(0, i - 1).some((_, j) => !c.boundary(j)))
      opposition = 'construction: but links punctuation-delimited constituents';
    else if (!clause && verb(c, i - 1, evidence) && /^(a|an|one|few|little|\d+)$/.test(next))
      restriction = 'complement: but limits the quantity in a single predicate';
    else if (!c.boundary(i - 1) && !(prev === 'not' && next === 'only'))
      opposition = 'construction: but joins two constituents';
  }
  return alternatives('opposition', 'contrast', form, { opposition, exception, restriction });
}

export const discourse: Rule = (p, { family, sentence, i }, evidence) => {
  const c = new Sentence(p.tokens[sentence]);
  if (family === 'way') return way(c, i, evidence);
  if (family === 'as') return temporal(c, i, evidence);
  if (family === 'contrast')
    return contrast(c, i, evidence, i <= 1 && sentence ? new Sentence(p.tokens[sentence - 1]) : undefined);
  return [];
};
