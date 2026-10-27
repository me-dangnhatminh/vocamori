import type { SavedSentence } from "@lingora/shared";

export async function loadSavedSentences(headers: HeadersInit): Promise<SavedSentence[]> {
  const sentences: SavedSentence[] = [];
  let cursor = "";
  do {
    const response = await fetch(`/api/sentences?cursor=${encodeURIComponent(cursor)}`, { headers });
    const result = await response.json() as { sentences?: SavedSentence[]; nextCursor?: string | null; error?: string };
    if (!response.ok || !Array.isArray(result.sentences)) throw new Error(result.error || "Saved sentences unavailable.");
    sentences.push(...result.sentences);
    const next = result.nextCursor || "";
    if (next && next === cursor) throw new Error("Invalid sentence pagination.");
    cursor = next;
  } while (cursor);
  return sentences;
}
