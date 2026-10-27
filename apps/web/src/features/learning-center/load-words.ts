import type { SavedWord } from "@lingora/shared";

export async function loadSavedWords(headers: HeadersInit): Promise<SavedWord[]> {
  const words: SavedWord[] = [];
  let cursor = "";
  do {
    const response = await fetch(`/api/words?cursor=${encodeURIComponent(cursor)}`, { headers });
    const result = await response.json() as { words?: SavedWord[]; nextCursor?: string | null; error?: string };
    if (!response.ok || !Array.isArray(result.words)) throw new Error(result.error || "Saved words unavailable.");
    words.push(...result.words);
    const next = result.nextCursor || "";
    if (next && next === cursor) throw new Error("Invalid vocabulary pagination.");
    cursor = next;
  } while (cursor);
  return words;
}
