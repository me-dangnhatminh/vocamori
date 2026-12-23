import type { DataRecord, DictionaryResult, DictionaryMode, DictionarySense } from '@vocamori/shared';
import { requestRuntimeMessage } from '../../platform/messaging';

export interface WordLookup extends DataRecord, Partial<DictionaryResult> {
  senses?: DictionarySense[];
  partOfSpeech?: string;
  translation?: string;
  engine?: string;
  error?: string;
}

export function lookupWord(
  word: string,
  sourceLanguage: string,
  language: string,
  engine: string,
  mode?: DictionaryMode,
): Promise<WordLookup> {
  return requestRuntimeMessage({
    type: 'lookup-word',
    word,
    sourceLanguage,
    language,
    engine,
    ...(mode ? { mode } : {}),
  });
}
