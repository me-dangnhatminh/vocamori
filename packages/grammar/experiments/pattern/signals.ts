import { concepts, type Note } from '../../src/index.ts';
import { compile, data } from '../../src/data.ts';
import { detectors } from '../../src/rules.ts';
import { Context, isBe, type Match, type Token } from '../../src/tokens.ts';
import type { Pos, Relation } from '../shared/passage.ts';

const { words, byTrigger, perfect } = compile(data, concepts);
const noun = (tag?: Pos) => tag?.pos === 'NOUN' || tag?.pos === 'PROPN';

// Reuse A's trigger filters, span builders and exclusions. Only the infinitive
// in the slot under consideration can extend the base-verb vocabulary.
function infinitive(c: Context, i: number, id: string, tags: Pos[]) {
  let to = id === 'purpose' ? i : i + 1;
  if (id === 'too-to') {
    to = i + 2;
    if (c.at(to) === 'for') while (to <= i + 7 && !c.boundary(to) && c.at(to) !== 'to') to++;
  }
  if (c.at(to) !== 'to' || tags[to + 1]?.tag !== 'VB') return;
  const base = new Set(words.base).add(c.at(to + 1));
  return detectors[id](new Context(c.tokens, { ...words, base }), i);
}

function perfectPos(c: Context, i: number, tags: Pos[], continuous: boolean, original?: Match) {
  const pred = c.predicate(i, (j) => c.participle(j) || tags[j]?.tag === 'VBN');
  if (!pred) return original;
  const { start, verb } = pred;
  const tail = c.skipModifiers(verb + 1);
  if (continuous) {
    if (c.at(verb) !== 'been') return original;
    if (noun(tags[tail])) return;
    if (tags[tail]?.tag === 'VBG' && detectors['present-perfect'](c, i)) return c.auxiliary(i, start, tail);
    return original;
  }
  if (tags[verb]?.pos === 'ADJ' && noun(tags[verb + 1])) return;
  if (original || tags[verb]?.tag !== 'VBN') return original;
  // A's lexical ambiguity guard should still block VBN before a bare noun.
  if (noun(tags[verb + 1]) && words.attributive.has(c.at(verb)) && verb === start) return;
  // A novel participle needs corroboration from an explicit object.
  if (!c.participle(verb) && !['DT', 'PRP', 'PRP$'].includes(tags[verb + 1]?.tag)) return;
  const participle = new Set(words.participle).add(c.at(verb));
  const attributive = new Set(words.attributive);
  attributive.delete(c.at(verb));
  return detectors['present-perfect'](new Context(c.tokens, { ...words, participle, attributive }), i);
}

function posMatch(c: Context, i: number, id: string, tags: Pos[], original?: Match): Match | undefined {
  switch (id) {
    case 'present-perfect':
    case 'present-perfect-continuous':
      return perfectPos(c, i, tags, id === 'present-perfect-continuous', original);
    case 'existential': {
      if (original || tags[i].tag !== 'EX' || tags[i - 1]?.pos === 'VERB') return original;
      const start = isBe(c.at(i + 1)) ? i : isBe(c.at(i - 1)) ? i - 1 : -1;
      if (start < 0) return;
      for (let j = start + 2; j <= start + 7 && !c.boundary(j); j++) {
        if (noun(tags[j])) return c.match(start, start + 1);
        if (!['ADJ', 'ADV', 'DET', 'NUM', 'PRON'].includes(tags[j].pos)) break;
      }
      return;
    }
    case 'turn-change': {
      if (original || tags[i].pos !== 'VERB') return original;
      let j = i + 1;
      while (tags[j]?.pos === 'ADV' || (words.degree.has(c.at(j)) && tags[j + 1]?.pos === 'ADJ')) j++;
      if (tags[j]?.pos === 'ADJ' && !noun(tags[j + 1]) && !words.path.has(c.at(j))) return c.match(i, j);
      return;
    }
    case 'contrast':
      if (c.at(i) === 'yet' && tags[i].tag === 'CC' && !c.boundary(i + 1)) return c.match(i);
      return original;
    case 'too-to':
      return original ?? infinitive(c, i, id, tags);
    case 'purpose': {
      const match = original ?? infinitive(c, i, id, tags);
      if (match && tags[i + 2]?.tag === 'PRP' && match.spans[0].end > c.tokens[i + 2].end) {
        return { spans: [{ start: match.spans[0].start, end: c.tokens[i + 2].end }] };
      }
      return match;
    }
    case 'used-to': {
      if (c.at(i + 1) !== 'to') return;
      const regular = original ?? infinitive(c, i, id, tags);
      if (tags[i + 2]?.tag !== 'VB') return regular;
      if (c.at(i) === 'used' && tags[i].tag === 'VBD' && noun(tags[i - 1]) && !words.instrument.has(c.at(i - 1)))
        return c.match(i, i + 2);
      if (c.at(i) === 'use' && noun(tags[i - 1])) {
        let j = i - 2;
        while (j >= i - 6 && ['DT', 'PRP$', 'JJ', 'NN', 'NNP', 'NNS'].includes(tags[j]?.tag)) j--;
        if (c.at(j) === 'did') return c.match(i, i + 2);
      }
      return regular;
    }
    case 'be-used-to': {
      if (original) return original;
      let j = i + 1;
      while (tags[j]?.tag === 'RB') j++;
      if (c.at(j) !== 'used' || c.at(j + 1) !== 'to' || tags[j + 1]?.tag !== 'IN') return;
      let end = j + 2;
      if (['PRP', 'VBG'].includes(tags[end]?.tag)) return c.auxiliary(i, i + 1, end);
      while (['DT', 'PRP$', 'JJ', 'CD'].includes(tags[end]?.tag)) end++;
      if (!noun(tags[end])) return;
      while (noun(tags[end + 1])) end++;
      return c.auxiliary(i, i + 1, end);
    }
    default:
      return original;
  }
}

function dependencyMatch(
  c: Context,
  i: number,
  id: string,
  tags: Pos[],
  rel: Relation[],
  match?: Match,
): Match | undefined {
  switch (id) {
    case 'present-perfect':
    case 'present-perfect-continuous': {
      const verb = c.skipModifiers(i + 1);
      if (rel[verb]?.dep === 'amod' && noun(tags[rel[verb].head])) return;
      const head = rel[i].head;
      if (
        !match &&
        id === 'present-perfect' &&
        rel[i].dep === 'aux' &&
        head > i + 1 &&
        tags[head]?.tag === 'VBN' &&
        c.at(head) !== 'been' &&
        !c.at(i).startsWith("'") &&
        rel.some((r, j) => j > i && j < head && r.head === head && r.dep === 'nsubj')
      ) {
        let start = head;
        while (start > i + 1 && tags[start - 1].tag === 'RB') start--;
        return c.auxiliary(i, start, head);
      }
      if (
        id === 'present-perfect-continuous' &&
        rel[verb]?.dep !== 'aux' &&
        ['attr', 'ccomp', 'xcomp'].includes(rel[c.skipModifiers(verb + 1)]?.dep)
      )
        return;
      break;
    }
    case 'modal-passive': {
      // A long or demonstrative subject can interrupt a passive question.
      const verb = rel[i].head;
      if (
        match ||
        rel[i].dep !== 'aux' ||
        verb <= i + 2 ||
        tags[verb]?.tag !== 'VBN' ||
        words.nonPassive.has(c.at(verb))
      )
        break;
      const be = rel.findIndex(
        (r, j) => j > i && j < verb && r.head === verb && r.dep === 'auxpass' && c.at(j) === 'be',
      );
      if (be < 0 || c.skipModifiers(be + 1) !== verb) break;
      if (rel.some((r, j) => j > i && j < be && r.head === verb && r.dep === 'nsubjpass'))
        return c.auxiliary(i, be, verb);
      break;
    }
    case 'used-to':
      if (!match || ['acl', 'relcl', 'amod'].includes(rel[i].dep)) return;
      // In a reduced relative, a second finite verb can be the matrix
      // predicate even if the parser attached it as a clausal complement.
      if (
        noun(tags[i - 1]) &&
        rel.some((r, j) => r.dep === 'ccomp' && r.head === i + 2 && ['VBD', 'VBZ', 'VBP'].includes(tags[j].tag))
      )
        return;
      // Fronted noun objects indicate an instrument. A bare "what" can
      // instead be the object of the embedded infinitive.
      if (rel.some((r, j) => j < i && r.head === i && r.dep === 'dobj' && noun(tags[j]))) return;
      break;
    case 'purpose': {
      const v = i + 1;
      if (tags[v]?.tag !== 'VB' || rel[i].head !== v) break;
      const { head, dep } = rel[v];
      if ((dep === 'relcl' || dep === 'acl') && (!match || match.spans[0].start === c.tokens[i].start)) return;
      const explicitObject = rel.some((r, j) => j > head && j < i && r.head === head && r.dep === 'dobj');
      const action = words.purposeAction.has(c.at(head)) && tags[head].pos === 'VERB';
      const marked = rel.some((r) => r.head === v && r.dep === 'mark');
      if (
        !match &&
        action &&
        ((dep === 'advcl' && !marked) || (dep === 'xcomp' && explicitObject && /^(use|used|uses)$/.test(c.at(head))))
      )
        match = c.match(i, v);
      if (!match) break;
      // Restrict the tail to the direct object, omitting following adjuncts.
      const object = rel.findIndex((r, j) => j > v && r.head === v && r.dep === 'dobj');
      if (object >= 0) return { spans: [{ start: match.spans[0].start, end: c.tokens[object].end }] };
      break;
    }
  }
  return match;
}

// Mirror A's rendering and precedence in this isolated experiment. Regression
// compares every field with A when both additional signals are off.
export function detect(text: string, tokens: Token[], tags?: Pos[], rel?: Relation[]): Note[] {
  const c = new Context(tokens, words);
  const notes: Note[] = [];
  for (const [i, token] of tokens.entries()) {
    const candidates: Note[] = [];
    for (const { conceptId, pattern, explanation } of byTrigger.get(token.word) ?? []) {
      let match = detectors[conceptId](c, i);
      if (tags) match = posMatch(c, i, conceptId, tags, match);
      if (tags && rel) match = dependencyMatch(c, i, conceptId, tags, rel, match);
      if (!match) continue;
      const { spans, question, negative } = match;
      const phrase = spans.map((s) => text.slice(s.start, s.end)).join(' … ');
      let template = explanation;
      if (conceptId === 'present-perfect') {
        if (question) {
          const verb = phrase.split(/\s+/).at(-1)!.toLowerCase();
          template =
            perfect.verbs.has(verb) && !/\bbeen\b/i.test(phrase)
              ? perfect.action.replace('{verb}', () => perfect.verbs.get(verb)!)
              : perfect.question;
        } else if (negative) template = perfect.negative;
      }
      candidates.push({ conceptId, pattern, spans, explanation: template.replace('{phrase}', () => phrase) });
    }
    const continuous = candidates.some((n) => n.conceptId === 'present-perfect-continuous');
    notes.push(...candidates.filter((n) => !continuous || n.conceptId !== 'present-perfect'));
  }
  return notes.sort((a, b) => a.spans[0].start - b.spans[0].start);
}
