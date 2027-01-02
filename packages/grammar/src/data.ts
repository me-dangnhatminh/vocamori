import manifest from '../data/manifest.json';
import lexicon from '../data/en/lexicon.json';
import rules from '../data/en/rules.json';
import notes from '../locales/vi/notes.json';
import perfect from '../locales/vi/perfect.json';

export const data = { manifest, lexicon, rules, notes, perfect };
export type Lexicon = Record<keyof typeof lexicon, ReadonlySet<string>>;
export type Rule = (typeof rules)[number] & { explanation: string };

function terms(field: string, value: string) {
  if (typeof value !== 'string' || !/^[a-z']+( [a-z']+)*$/.test(value)) {
    throw new Error(`Malformed grammar tokens for ${field}`);
  }
  const words = value.split(' ');
  if (new Set(words).size !== words.length) throw new Error(`Duplicate token in ${field}`);
  return new Set(words);
}

function validateTemplate(text: string, id: string) {
  if (typeof text !== 'string' || !text.includes('{phrase}') || /[{}]/.test(text.replace('{phrase}', ''))) {
    throw new Error(`Invalid Vietnamese explanation for ${id}`);
  }
}

export function compile(dataset: typeof data, concepts: string[]) {
  const { manifest, lexicon, rules, notes, perfect } = dataset;
  if (
    manifest.format !== 1 ||
    manifest.language !== 'en' ||
    manifest.locale !== 'vi' ||
    typeof manifest.version !== 'string' ||
    !/^\d+\.\d+\.\d+$/.test(manifest.version)
  )
    throw new Error('Unsupported grammar manifest');

  const words = {} as Lexicon;
  for (const key of Object.keys(data.lexicon) as (keyof Lexicon)[]) words[key] = terms(key, lexicon[key]);
  for (const key of ['question', 'negative'] as const) validateTemplate(perfect[key], key);

  if (!perfect.action.includes('{verb}')) throw new Error('Missing verb placeholder');
  validateTemplate(perfect.action.replace('{verb}', ''), 'action');
  const verbs = new Map(Object.entries(perfect.verbs));
  for (const [key, verb] of verbs) {
    if (!/^[a-z]+$/.test(key) || typeof verb !== 'string' || !verb.trim() || /[{}]/.test(verb))
      throw new Error('Invalid verb gloss');
  }

  const translations = new Map<string, string>();
  for (const { conceptId, explanation } of notes) {
    if (!concepts.includes(conceptId) || translations.has(conceptId))
      throw new Error(`Unknown or duplicate note: ${conceptId}`);
    validateTemplate(explanation, conceptId);
    translations.set(conceptId, explanation);
  }
  const remaining = new Set(concepts);
  const byTrigger = new Map<string, Rule[]>();
  for (const rule of rules) {
    const { conceptId, pattern, triggers } = rule;
    if (!remaining.delete(conceptId)) throw new Error(`Unknown or duplicate rule: ${conceptId}`);
    const explanation = translations.get(conceptId);
    if (!explanation || typeof pattern !== 'string' || !pattern.trim())
      throw new Error(`Incomplete rule: ${conceptId}`);
    for (const word of terms(conceptId, triggers)) {
      const entries = byTrigger.get(word) ?? [];
      entries.push({ ...rule, explanation });
      byTrigger.set(word, entries);
    }
  }
  if (remaining.size) throw new Error(`Missing grammar rules: ${[...remaining].join(', ')}`);
  return { words, byTrigger, perfect: { ...perfect, verbs } };
}
