import { words } from '../../contextual/engine/context.ts';
import type { Annotation, Passage } from '../../shared/passage.ts';
import snapshot from '../data/morphology.json';
import type { Evidence } from './types.ts';

const irregular = new Map(Object.entries(snapshot.data.irregular));
const irregularLemmas = new Set(irregular.values());
const separatePast = new Set([...irregular].filter(([form]) => !words.participle.has(form)).map(([, lemma]) => lemma));
const verbs = new Set([...words.base, ...irregularLemmas, ...snapshot.data.silentE.map((stem) => stem + 'e')]);
const adjectives = new Set([...words.state, ...words.predicateAdjective]);

// Reverse spelling changes only for stems licensed by the bundled lexica.
function stems(stem: string) {
  const candidates = [stem, stem + 'e'];
  if (stem.endsWith('i')) candidates.push(stem.slice(0, -1) + 'y');
  if (/([^aeiou])\1$/.test(stem)) candidates.push(stem.slice(0, -1));
  return candidates;
}

function lookup(word: string) {
  const result: Evidence[] = [];
  function add(lemma: string, pos: string) {
    result.push({ lemma, pos, source: 'morphology-' + snapshot.version });
  }

  if (verbs.has(word)) add(word, 'VB');
  if (words.existentialNoun.has(word)) add(word, 'NN');
  const irregularLemma = irregular.get(word);
  if (irregularLemma) {
    const participle = words.participle.has(word);
    if (participle) add(irregularLemma, 'VBN');
    if (!participle || !separatePast.has(irregularLemma)) add(irregularLemma, 'VBD');
  }
  if (word.endsWith('s')) {
    const singular = word.endsWith('ies')
      ? word.slice(0, -3) + 'y'
      : /(?:ch|sh|s|x|z|o)es$/.test(word)
        ? word.slice(0, -2)
        : word.slice(0, -1);
    if (verbs.has(singular)) add(singular, 'VBZ');
    if (words.existentialNoun.has(singular)) add(singular, 'NNS');
  }
  const suffix = /(ed|ing)$/.exec(word)?.[1];
  if (suffix && !irregularLemma) {
    for (const lemma of stems(word.slice(0, -suffix.length))) {
      if (!verbs.has(lemma)) continue;
      if (suffix === 'ing') add(lemma, 'VBG');
      else if (!irregularLemmas.has(lemma)) {
        add(lemma, 'VBD');
        add(lemma, 'VBN');
      }
    }
  }
  const comparative = /(er|est)$/.exec(word)?.[1];
  const roots = comparative ? stems(word.slice(0, -comparative.length)).filter((s) => adjectives.has(s)) : [];
  if (roots.length) for (const lemma of roots) add(lemma, 'JJ');
  else if (adjectives.has(word)) add(word, 'JJ');
  return result;
}

export function evidenceFor(p: Passage, sentence: number): Evidence[][] {
  return p.tokens[sentence].map(({ word }) => lookup(word));
}

// Clause reads a single tag per token. Prefer participles over past tense and
// retain an independent noun/adjective signal in the coarse POS field.
export function lexicalAnnotation(signals: Evidence[][]): Annotation {
  const tags = signals.map((entries) => {
    const forms = entries.map(({ pos }) => pos);
    const tag = forms.includes('VBN') ? 'VBN' : (forms.find((pos) => pos.startsWith('VB')) ?? forms[0] ?? '_');
    const pos = forms.includes('JJ')
      ? 'ADJ'
      : forms.some((pos) => pos.startsWith('NN'))
        ? 'NOUN'
        : tag.startsWith('VB')
          ? 'VERB'
          : '_';
    return { tag, pos };
  });
  // The frozen API requires a valid index. '_' never licenses a dependency rule.
  return { tags, relations: tags.map((_, head) => ({ head, dep: '_' })) };
}
