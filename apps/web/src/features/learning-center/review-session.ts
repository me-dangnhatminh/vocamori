import type { SavedWord } from "@lingora/shared";
import { maskWordInContext } from "./recall";

export interface ReviewSessionOptions {
  book: string;
  query: string;
  dueOnly: boolean;
  mode: "flashcard" | "recall";
}

/** Choose reviewable words in saved order; a word can appear only once per session. */
export function reviewSessionCandidates(words: readonly SavedWord[], options: ReviewSessionOptions, now = Date.now()): SavedWord[] {
  const seen = new Set<string>();
  const search = options.query.trim().toLocaleLowerCase();
  return words.filter(item => {
    if (!item.id || seen.has(item.id)) return false;
    if (options.book !== "all" && item.book !== options.book) return false;
    if (options.dueOnly && item.srs?.dueAt && item.srs.dueAt > now) return false;
    if (search && !`${item.word} ${item.context}`.toLocaleLowerCase().includes(search)) return false;
    if (options.mode === "recall" && !maskWordInContext(item.word, item.context)) return false;
    seen.add(item.id);
    return true;
  });
}
