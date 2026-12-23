import { SUPPORTED_TRANSLATION_ENGINES } from '../constants/index.ts';
import type { TranslationEngineId } from '../types/index.ts';
import { isRecord } from '../utils/index.ts';
import { classifySelection } from './phrases.ts';

export const dictionaryParts = {
  n: 'noun',
  v: 'verb',
  adj: 'adjective',
  adv: 'adverb',
  pron: 'pronoun',
  prep: 'preposition',
  conj: 'conjunction',
  int: 'interjection',
  phr: 'phrase',
  web: 'unknown',
} as const;
export type MeaningKey = keyof typeof dictionaryParts;
export type DictionaryDirection =
  { sourceLanguage: 'en'; targetLanguage: 'vi' } | { sourceLanguage: 'vi'; targetLanguage: 'en' };
export type DictionaryMode = 'lookup' | 'withTranslation';
export type DictionaryRequest = DictionaryDirection & {
  word: string;
  engine?: TranslationEngineId;
  mode?: DictionaryMode;
};
export type DictionarySense = { lemma?: string; group: MeaningKey; text: string; sources: string[] };
export type Meanings = Partial<Record<MeaningKey, string[]>>;
export type BilingualResult = DictionaryDirection & {
  word: string;
  meanings: Meanings;
  senses: DictionarySense[];
  datasetVersion: string | null;
  partial: boolean;
  lemma?: string;
  engine?: TranslationEngineId;
  fallback?: boolean;
};
const parts = new Map<string, MeaningKey>();
for (const [key, name] of Object.entries(dictionaryParts)) {
  parts.set(key, key as MeaningKey);
  parts.set(name, key as MeaningKey);
}
export function meaningGroup(value: unknown): MeaningKey {
  return typeof value === 'string' ? (parts.get(value.trim().toLowerCase().replace(/\.$/u, '')) ?? 'web') : 'web';
}
export function dictionaryRequest(input: unknown): DictionaryRequest | null {
  if (!isRecord(input)) return null;
  const { sourceLanguage, targetLanguage, engine, mode } = input;
  const word = typeof input.word === 'string' ? input.word.trim().normalize('NFC') : '';
  if (
    !((sourceLanguage === 'en' && targetLanguage === 'vi') || (sourceLanguage === 'vi' && targetLanguage === 'en')) ||
    word.length > 100 ||
    !/^\p{L}[\p{L}\p{M}'’-]*(?: +\p{L}[\p{L}\p{M}'’-]*)*$/u.test(word) ||
    classifySelection(word, sourceLanguage) === 'sentence' ||
    (engine !== undefined && (typeof engine !== 'string' || !SUPPORTED_TRANSLATION_ENGINES.has(engine))) ||
    (mode !== undefined && mode !== 'lookup' && mode !== 'withTranslation')
  )
    return null;
  return {
    word,
    sourceLanguage,
    targetLanguage,
    engine: engine ?? 'google',
    mode: mode ?? 'lookup',
  } as DictionaryRequest;
}
const clean = (s: unknown) => (typeof s === 'string' ? s.trim().normalize('NFC').replace(/\s+/gu, ' ') : '');
export function mergeSenses(...sets: readonly (readonly DictionarySense[])[]) {
  const senses: DictionarySense[] = [];
  const index = new Map<string, DictionarySense>();
  const meanings: Meanings = {};
  for (const set of sets)
    for (const item of set) {
      if (!isRecord(item) || !Array.isArray(item.sources)) continue;
      const text = clean(item.text),
        lemma = clean(item.lemma),
        group = meaningGroup(item.group);
      const sources = [...new Set(item.sources.map(clean).filter(Boolean))];
      if (!text || !sources.length) continue;
      const key = JSON.stringify([lemma, group, text]);
      const existing = index.get(key);
      if (existing) {
        existing.sources = [...new Set([...existing.sources, ...sources])];
        continue;
      }
      const sense = { ...(lemma ? { lemma } : {}), group, text, sources };
      senses.push(sense);
      index.set(key, sense);
      const bucket = (meanings[group] ??= []);
      if (!bucket.includes(text)) bucket.push(text);
    }
  const lemma = senses[0]?.lemma;
  return { meanings, senses, ...(lemma && senses.every((s) => s.lemma === lemma) ? { lemma } : {}) };
}
export function visibleSenses(senses: readonly DictionarySense[]) {
  const tagged = senses.filter((s) => s.group !== 'web');
  const labels = new Set(tagged.map((s) => s.text));
  return [...tagged, ...senses.filter((s) => s.group === 'web' && !labels.has(s.text))];
}
export function senseFields(sense: DictionarySense, word: string) {
  return { translation: sense.text, lemma: sense.lemma || word, partOfSpeech: dictionaryParts[sense.group] };
}
export function parseBilingualResult(value: unknown, query: DictionaryRequest): BilingualResult | null {
  if (
    !isRecord(value) ||
    value.word !== query.word ||
    value.sourceLanguage !== query.sourceLanguage ||
    value.targetLanguage !== query.targetLanguage ||
    !isRecord(value.meanings) ||
    !Array.isArray(value.senses) ||
    typeof value.partial !== 'boolean' ||
    (value.datasetVersion !== null && (typeof value.datasetVersion !== 'string' || !value.datasetVersion.trim()))
  )
    return null;
  const merged = mergeSenses(value.senses);
  if (value.senses.length && !merged.senses.length) return null;
  const engine =
    typeof value.engine === 'string' && SUPPORTED_TRANSLATION_ENGINES.has(value.engine)
      ? (value.engine as TranslationEngineId)
      : undefined;
  return {
    word: query.word,
    sourceLanguage: query.sourceLanguage,
    targetLanguage: query.targetLanguage,
    ...merged,
    datasetVersion: value.datasetVersion as string | null,
    partial: value.partial,
    ...(engine ? { engine, fallback: value.fallback === true } : {}),
  } as BilingualResult;
}

export function senseGroups(senses: readonly DictionarySense[]) {
  const groups = new Map<string, DictionarySense[]>();
  for (const sense of visibleSenses(senses)) {
    const label = [sense.lemma, sense.group + '.'].filter(Boolean).join(' · ');
    const group = groups.get(label) ?? [];
    if (group.length < 4) group.push(sense);
    groups.set(label, group);
  }
  return [...groups];
}

/** Engines without POS metadata use the same unclassified group as the dictionary contract. */
export function providerSenses(engine: string, translation: string, tagged: readonly DictionarySense[] = []) {
  return mergeSenses(tagged, [{ group: 'web', text: translation, sources: [engine] }]);
}
