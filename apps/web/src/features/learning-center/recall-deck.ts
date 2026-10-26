import type { SavedWord } from "@lingora/shared";
import { maskWordInContext } from "./recall";

export type RecallMode = "flashcard" | "recall" | "dictation" | "quiz";
export type RecallScope = "dueOnly" | "dueNew" | "all";
export type RecallOrder = "priority" | "sequential" | "random";
export type RecallDirection = "envi" | "vien";
export type RecallLimit = 5 | 10 | 20 | "all";

export interface RecallSettings {
  order: RecallOrder;
  scope: RecallScope;
  mode: RecallMode;
  limit: RecallLimit;
  direction: RecallDirection;
}

export const DEFAULT_RECALL_SETTINGS: RecallSettings = {
  order: "priority", scope: "dueNew", mode: "flashcard", limit: 10, direction: "envi",
};

export function isWordDue(word: SavedWord, now = Date.now()): boolean {
  return Boolean(word.srs && word.srs.stage !== "new" && (word.srs.dueAt === undefined || word.srs.dueAt <= now));
}

export function wordCounts(words: readonly SavedWord[], now = Date.now()) {
  return words.reduce((counts, word) => {
    counts.total++;
    if (!word.srs || word.srs.stage === "new") counts.new++;
    else if (isWordDue(word, now)) {
      if (word.srs.stage === "learning") counts.learning++;
      else counts.due++;
    }
    return counts;
  }, { total: 0, new: 0, learning: 0, due: 0 });
}

export function recallQueue(words: readonly SavedWord[], settings: RecallSettings, now = Date.now(), random = Math.random): SavedWord[] {
  const seen = new Set<string>();
  const languageCounts = new Map<string, number>();
  if (settings.mode === "quiz") for (const word of words) {
    const language = word.targetLanguage || "vi";
    languageCounts.set(language, (languageCounts.get(language) || 0) + 1);
  }
  const candidates = words.filter(word => {
    if (!word.id || seen.has(word.id)) return false;
    if (settings.mode === "recall" && !maskWordInContext(word.word, word.context)) return false;
    if (settings.mode === "quiz" && (languageCounts.get(word.targetLanguage || "vi") || 0) < 2) return false;
    if (settings.scope === "dueOnly" && !isWordDue(word, now)) return false;
    if (settings.scope === "dueNew" && word.srs?.stage !== "new" && word.srs && !isWordDue(word, now)) return false;
    seen.add(word.id);
    return true;
  });
  if (settings.order === "priority") {
    const rank = (word: SavedWord) => word.srs?.stage !== "new" && isWordDue(word, now)
      ? word.srs?.stage === "learning" ? 1 : 0 : word.srs?.stage === "new" || !word.srs ? 2 : 3;
    candidates.sort((a, b) => rank(a) - rank(b));
  } else if (settings.order === "random") {
    for (let index = candidates.length - 1; index > 0; index--) {
      const swap = Math.floor(random() * (index + 1));
      [candidates[index], candidates[swap]] = [candidates[swap], candidates[index]];
    }
  }
  return settings.limit === "all" ? candidates : candidates.slice(0, settings.limit);
}

export function parseRecallSettings(value: unknown): RecallSettings {
  if (!value || typeof value !== "object") return { ...DEFAULT_RECALL_SETTINGS };
  const settings = value as Record<string, unknown>;
  return {
    order: settings.order === "priority" || settings.order === "sequential" || settings.order === "random" ? settings.order : "priority",
    scope: settings.scope === "dueOnly" || settings.scope === "dueNew" || settings.scope === "all" ? settings.scope : "dueNew",
    mode: settings.mode === "flashcard" || settings.mode === "recall" || settings.mode === "dictation" || settings.mode === "quiz" ? settings.mode : "flashcard",
    limit: settings.limit === "all" || settings.limit === 5 || settings.limit === 10 || settings.limit === 20 ? settings.limit : 10,
    direction: settings.direction === "vien" ? "vien" : "envi",
  };
}
