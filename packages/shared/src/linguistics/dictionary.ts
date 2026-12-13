import { isRecord } from '../utils/index.ts';

export interface DictionaryDefinition {
  partOfSpeech: string;
  definition: string;
  example: string;
}

export type EnglishAccent = 'US' | 'UK';

export interface Pronunciation {
  phonetic: string;
  audio: string;
  accent: EnglishAccent;
}

export interface DictionaryResult {
  phonetic: string;
  pronunciations: Partial<Record<EnglishAccent, Pronunciation>>;
  definitions: DictionaryDefinition[];
  lemma?: string;
  synonyms?: string[];
}

export interface DictionaryEntry extends DictionaryResult {
  audio: string;
  partOfSpeech: string;
  example: string;
}

const ENGLISH_ACCENTS: readonly EnglishAccent[] = ['US', 'UK'];

export function availablePronunciationAccents(
  pronunciations: DictionaryResult['pronunciations'] = {},
): EnglishAccent[] {
  return ENGLISH_ACCENTS.filter((accent) => pronunciations[accent]?.phonetic || pronunciations[accent]?.audio);
}

export function selectPronunciation(
  pronunciations: DictionaryResult['pronunciations'] = {},
  preferred: EnglishAccent,
): Pronunciation | undefined {
  const accents = availablePronunciationAccents(pronunciations);
  const accent = accents.includes(preferred) ? preferred : accents[0];
  const variant = accent && pronunciations[accent];
  return variant && { ...variant, accent };
}

function normalizePhonetic(value: unknown): string {
  return typeof value === 'string'
    ? value
        .trim()
        .replace(/^\/+|\/+$/g, '')
        .slice(0, 80)
    : '';
}

export function formatPhonetic(value: unknown): string {
  const phonetic = normalizePhonetic(value);
  return phonetic ? `/${phonetic}/` : '';
}

function pronunciationAccentFromAudio(audio: string): EnglishAccent | undefined {
  if (/(?:^|[-_/])us(?:[-_.?/]|$)/i.test(audio)) return 'US';
  if (/(?:^|[-_/])(?:uk|gb)(?:[-_.?/]|$)/i.test(audio)) return 'UK';
}

/** Read lookup details while leaving audio URL validation to the caller's transport. */
export function parseDictionaryEntry(entry: unknown, acceptAudio: (audio: string) => string): DictionaryEntry | null {
  if (!isRecord(entry)) return null;
  let phonetic = normalizePhonetic(entry.phonetic);
  let audio = '';
  let example = '';
  const pronunciations: DictionaryResult['pronunciations'] = {};
  const definitions: DictionaryDefinition[] = [];
  const synonyms = new Set<string>();
  const collectSynonyms = (value: unknown) => {
    if (!Array.isArray(value)) return;
    for (const synonym of value) {
      if (synonyms.size === 6) break;
      if (typeof synonym === 'string' && synonym.trim()) synonyms.add(synonym.trim());
    }
  };
  for (const item of Array.isArray(entry.phonetics) ? entry.phonetics : []) {
    if (!isRecord(item)) continue;
    const text = normalizePhonetic(item.text);
    const sample = typeof item.audio === 'string' && item.audio ? acceptAudio(item.audio) : '';
    const accent = pronunciationAccentFromAudio(sample);
    phonetic ||= text;
    audio ||= sample;
    if (accent && !pronunciations[accent]) pronunciations[accent] = { phonetic: text, audio: sample, accent };
  }
  for (const meaning of Array.isArray(entry.meanings) ? entry.meanings : []) {
    if (!isRecord(meaning)) continue;
    collectSynonyms(meaning.synonyms);
    for (const item of Array.isArray(meaning.definitions) ? meaning.definitions : []) {
      if (!isRecord(item)) continue;
      if (!example && typeof item.example === 'string') example = item.example.slice(0, 2000);
      if (typeof item.definition !== 'string' || !item.definition) continue;
      collectSynonyms(item.synonyms);
      if (definitions.length < 3) {
        definitions.push({
          partOfSpeech: typeof meaning.partOfSpeech === 'string' ? meaning.partOfSpeech : '',
          definition: item.definition.slice(0, 500),
          example: typeof item.example === 'string' ? item.example.slice(0, 300) : '',
        });
      }
    }
  }
  const firstMeaning = Array.isArray(entry.meanings) ? entry.meanings[0] : undefined;
  const partOfSpeech =
    isRecord(firstMeaning) && typeof firstMeaning.partOfSpeech === 'string'
      ? firstMeaning.partOfSpeech.slice(0, 80)
      : '';
  const lemma = (typeof entry.lemma === 'string' && entry.lemma) || (typeof entry.word === 'string' ? entry.word : '');
  return {
    phonetic,
    audio,
    pronunciations,
    definitions,
    partOfSpeech,
    example,
    ...(lemma ? { lemma } : {}),
    ...(synonyms.size ? { synonyms: [...synonyms] } : {}),
  };
}
