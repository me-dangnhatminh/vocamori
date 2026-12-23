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
  dictionarySource?: 'google';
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
    const accent =
      pronunciationAccentFromAudio(sample) || (item.accent === 'US' || item.accent === 'UK' ? item.accent : undefined);
    phonetic ||= text;
    audio ||= sample;
    if (!accent) continue;
    const existing = pronunciations[accent];
    if (!existing || (item.accent === accent && text && !existing.phonetic)) {
      pronunciations[accent] = { phonetic: text, audio: existing?.audio || sample, accent };
    }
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
    ...(entry.dictionarySource === 'google' ? { dictionarySource: 'google' as const } : {}),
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

// The secondary source supplies definitions, never audio or a pronunciation
// for a potentially different spelling (e.g. ran → run).
function googleDefinitions(data: unknown, word: string) {
  if (!Array.isArray(data) || !Array.isArray(data[12])) return null;
  const meanings = [];
  let lemma = '';
  for (const group of data[12]) {
    if (!Array.isArray(group) || typeof group[0] !== 'string' || !Array.isArray(group[1])) continue;
    const definitions = [];
    for (const sense of group[1]) {
      if (!Array.isArray(sense) || typeof sense[0] !== 'string' || !sense[0].trim()) continue;
      definitions.push({ definition: sense[0].trim().slice(0, 500) });
      if (definitions.length === 3) break;
    }
    if (!definitions.length) continue;
    if (typeof group[2] === 'string') lemma ||= group[2].trim().slice(0, 100);
    meanings.push({ partOfSpeech: group[0].slice(0, 80), definitions });
    if (meanings.length === 3) break;
  }
  return meanings.length ? { word: lemma || word, meanings } : null;
}

/** The caller owns I/O and cancellation. Only a confirmed 404 resolves to null. */
export async function lookupEnglishEntry(
  candidates: string[],
  read: (url: string, secondary: boolean) => Promise<unknown>,
): Promise<Record<string, unknown> | null> {
  for (const candidate of candidates) {
    try {
      const data = await read(
        'https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(candidate),
        false,
      );
      if (data === null) continue;
      if (Array.isArray(data) && isRecord(data[0]) && typeof data[0].word === 'string') {
        return { ...data[0], lemma: data[0].word || candidate };
      }
    } catch {
      // A provider outage affects the remaining spellings too.
    }
    const word = candidates[0]!;
    const url =
      'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=en&dt=md&q=' + encodeURIComponent(word);
    const fallback = googleDefinitions(await read(url, true), word);
    if (!fallback) throw new Error('Dictionary unavailable');
    return { ...fallback, lemma: fallback.word, dictionarySource: 'google' };
  }
  return null;
}
