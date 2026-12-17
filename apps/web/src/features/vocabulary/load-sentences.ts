import type { SavedSentence } from '@vocamori/shared';

export async function loadSavedSentences(headers: HeadersInit, signal?: AbortSignal): Promise<SavedSentence[]> {
  const sentences: SavedSentence[] = [];
  const seenCursors = new Set<string>();
  let cursor = '';
  do {
    const response = await fetch(`/api/sentences?cursor=${encodeURIComponent(cursor)}`, { headers, signal });
    const result = (await response.json()) as {
      sentences?: SavedSentence[];
      nextCursor?: string | null;
      error?: string;
    };
    if (!response.ok || !Array.isArray(result.sentences))
      throw new Error(result.error || 'Saved sentences unavailable.');
    sentences.push(...result.sentences);
    const next = result.nextCursor || '';
    if (next && seenCursors.has(next)) throw new Error('Invalid sentence pagination.');
    if (next) seenCursors.add(next);
    cursor = next;
  } while (cursor);
  return sentences;
}
