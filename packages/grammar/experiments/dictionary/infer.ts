import { data } from '../../src/data.ts';
import { analyzeGrammar, createAnalyzer, type Note } from '../../src/index.ts';
import type { Token } from '../../src/tokens.ts';
import { analyze as contextual } from '../contextual/engine/index.ts';
import { prepare, type Passage, type Pos } from '../shared/passage.ts';
import { analyze } from '../clause-competition/engine/index.ts';
import { evidenceFor, lexicalAnnotation } from '../clause-competition/engine/morphology.ts';
import type { Choice, Evidence } from '../clause-competition/engine/types.ts';
import type { Method, Mode } from './config.ts';
import { candidates, type Lexicon } from './lookup.ts';

export type TokenTrace = Token & {
  sentence: number;
  i: number;
  groups: string[];
  eligible: Evidence[];
  received: Evidence[];
  ignored: Evidence[];
  merged: Evidence[];
  annotation?: Pos;
  narrowed: boolean;
};
type Result = { notes: Note[]; choices: Choice[]; tokens: TokenTrace[] };

function checkAlignment(p: Passage) {
  const { text, tokens } = prepare(p);
  if (text !== p.text || tokens.length !== p.tokens.length) throw Error('Passage alignment error');
  for (const [sentence, expected] of tokens.entries()) {
    const actual = p.tokens[sentence];
    if (
      expected.length !== actual?.length ||
      expected.some(
        ({ word, start, end }, i) => actual[i]?.word !== word || actual[i].start !== start || actual[i].end !== end,
      )
    )
      throw Error('Token alignment error');
  }
}

function augmentPattern(verbs: readonly string[]) {
  const base = [...new Set([...data.lexicon.base.split(' '), ...verbs])].join(' ');
  return createAnalyzer({ ...data, lexicon: { ...data.lexicon, base } });
}

function merge(prior: Evidence[], received: Evidence[]) {
  return [...prior, ...received.filter((e) => !prior.some((old) => old.lemma === e.lemma && old.pos === e.pos))];
}

export function createRunner(index: Lexicon | undefined, method: Method, mode: Mode) {
  if (mode !== 'base' && !index) throw Error('Missing grammar dictionary index');
  const active = mode === 'base' ? undefined : index;
  const onlyVerbs = method === 'A' || mode === 'verbs';
  const verbs = onlyVerbs && active ? new Set(active.verbs) : undefined;
  const pattern = method === 'A' && active ? augmentPattern(active.verbs) : analyzeGrammar;
  const clause = method === 'M' || method === 'DM';

  return (p: Passage, trace = false): Result => {
    checkAlignment(p);
    const tokens: TokenTrace[] = [];
    if (!trace && method === 'A') return { notes: pattern(p.text), choices: [], tokens };
    if (!trace && !active) {
      if (method === 'R') return { notes: contextual(p).notes, choices: [], tokens };
      if (clause) return { ...analyze(p, method), tokens };
    }

    const signals = p.tokens.map((sentenceTokens, sentence) => {
      const prior = clause ? evidenceFor(p, sentence) : undefined;
      return sentenceTokens.map((token, i) => {
        const groups = active?.entries.get(token.word) ?? [];
        const eligible = candidates(token.word, groups);
        // Compare the exact supplement before each method deduplicates its own lexicon.
        const received = onlyVerbs ? eligible.filter((e) => e.pos === 'VB' && verbs?.has(token.word)) : eligible;
        const merged = prior ? merge(prior[i], received) : received;
        if (trace)
          tokens.push({
            sentence,
            i,
            ...token,
            groups: [...groups],
            eligible,
            received,
            ignored: eligible.filter((e) => !received.includes(e)),
            merged,
            narrowed: method !== 'A' && merged.length > 1,
          });
        return merged;
      });
    });

    if (method === 'A') return { notes: pattern(p.text), choices: [], tokens };
    // The frozen Clause engine creates its own annotations. Mirror them only for diagnostics.
    const hasSignals = signals.some((sentence) => sentence.some((entries) => entries.length));
    const annotations = hasSignals && (trace || method === 'R') ? signals.map(lexicalAnnotation) : undefined;
    if (trace && annotations) {
      for (const token of tokens) {
        const annotation = annotations[token.sentence];
        if ('tags' in annotation) token.annotation = annotation.tags[token.i];
      }
    }
    if (method === 'R') return { notes: contextual(p, annotations).notes, choices: [], tokens };
    return { ...analyze(p, method, { evidenceFor: (_, sentence) => signals[sentence] }), tokens };
  };
}
