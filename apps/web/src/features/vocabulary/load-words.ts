import type { SavedWord } from '@vocamori/shared';

export interface LoadWordsPageOptions {
  limit?: number;
  cursor?: string;
  deck?: string;
  q?: string;
  status?: string;
  signal?: AbortSignal;
}

export interface WordsPageResult {
  words: SavedWord[];
  nextCursor: string | null;
}

export async function loadWordsPage(
  headers: HeadersInit,
  options: LoadWordsPageOptions = {},
): Promise<WordsPageResult> {
  const params = new URLSearchParams();
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.deck) params.set('deck', options.deck);
  if (options.q?.trim()) params.set('q', options.q.trim());
  if (options.status && options.status !== 'all') params.set('status', options.status);
  const query = params.toString();
  const response = await fetch(`/api/words${query ? `?${query}` : ''}`, {
    headers,
    signal: options.signal,
  });
  const result = (await response.json()) as { words?: SavedWord[]; nextCursor?: string | null; error?: string };
  if (!response.ok || !Array.isArray(result.words)) throw new Error(result.error || 'Saved words unavailable.');
  return { words: result.words, nextCursor: result.nextCursor || null };
}

export async function loadSavedWords(
  headers: HeadersInit,
  options: Omit<LoadWordsPageOptions, 'cursor'> = {},
): Promise<SavedWord[]> {
  const words: SavedWord[] = [];
  const seenCursors = new Set<string>();
  let cursor = '';
  do {
    const page = await loadWordsPage(headers, { ...options, cursor });
    words.push(...page.words);
    const next = page.nextCursor || '';
    if (next && (next === cursor || seenCursors.has(next))) throw new Error('Invalid vocabulary pagination.');
    if (next) seenCursors.add(next);
    cursor = next;
  } while (cursor);
  return words;
}
