import type { DataRecord, SavedWord } from '@vocamori/shared';
import { requestRuntimeMessage } from '../../platform/messaging';

interface SavedWordsResponse extends DataRecord {
  ownerId?: string | null;
  words?: SavedWord[];
  decks?: string[];
  online?: boolean;
  authExpired?: boolean;
  rejectedCount?: number;
  error?: string;
}

export function requestSavedWords(): Promise<SavedWordsResponse> {
  return requestRuntimeMessage({ type: 'list-words' }, (response) => Array.isArray(response.words));
}
