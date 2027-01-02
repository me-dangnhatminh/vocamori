import { compile, data } from './data.ts';
import { detectors } from './rules.ts';
import { Context, normalize, sentences, type Span } from './tokens.ts';

export { normalize, type Span };
export type Note = { conceptId: string; pattern: string; explanation: string; spans: Span[] };
export const concepts = Object.keys(detectors);
export const version = data.manifest.version;

export function createAnalyzer(dataset = data) {
  const { words, byTrigger, perfect } = compile(dataset, concepts);
  return function analyzeGrammar(raw: string): Note[] {
    const text = normalize(raw);
    if (text.length > 2000) throw new RangeError('Grammar input exceeds 2,000 UTF-16 code units');
    const notes: Note[] = [];
    for (const tokens of sentences(text)) {
      const c = new Context(tokens, words);
      for (const [i, { word }] of tokens.entries()) {
        const rules = byTrigger.get(word);
        if (!rules) continue;
        const candidates: Note[] = [];
        for (const { conceptId, pattern, explanation } of rules) {
          const match = detectors[conceptId](c, i);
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
        // Only the continuous reading supersedes a simultaneous perfect at this auxiliary.
        const continuous = candidates.some((note) => note.conceptId === 'present-perfect-continuous');
        for (const note of candidates) if (!continuous || note.conceptId !== 'present-perfect') notes.push(note);
      }
    }
    return notes.sort((a, b) => a.spans[0].start - b.spans[0].start);
  };
}

export const analyzeGrammar = createAnalyzer();
