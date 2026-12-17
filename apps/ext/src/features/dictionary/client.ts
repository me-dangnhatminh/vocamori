import type { DataRecord, DictionaryResult } from '@vocamori/shared';
import { requestRuntimeMessage } from '../../platform/messaging';

export interface WordLookup extends DataRecord, Partial<DictionaryResult> {
  translation?: string;
  engine?: string;
  error?: string;
}

export function lookupWord(
  word: string,
  sourceLanguage: string,
  language: string,
  engine: string,
): Promise<WordLookup> {
  return requestRuntimeMessage({ type: 'lookup-word', word, sourceLanguage, language, engine });
}
