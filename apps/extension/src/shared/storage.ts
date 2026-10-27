import type { Session, SavedWord, PendingSentence, PendingDeletion, PendingReview, WordCache } from "./types";

export const STORAGE_KEYS = {
  session: "session",
  savedWords: "savedWords",
  pendingSentences: "pendingSentences",
  pendingDeletions: "pendingDeletions",
  pendingReviews: "pendingReviews",
  pendingPreferences: "pendingPreferences",
  preferencesCache: "preferencesCache",
  wordCache: "wordCache",
  wordLookupCounts: "wordLookupCounts",
  wordSrsMap: "wordSrsMap",
} as const;

export interface SrsRecord {
  stage: "new" | "learning" | "review" | "mastered";
  intervalDays: number;
  easeFactor: number;
  reps: number;
  lapses: number;
  dueAt: number;
  lastReviewedAt: number;
}

export interface LocalStorageShape extends Record<string, unknown> {
  session?: Session;
  savedWords?: SavedWord[];
  pendingSentences?: PendingSentence[];
  pendingDeletions?: PendingDeletion[];
  pendingReviews?: PendingReview[];
  pendingPreferences?: Record<string, unknown>;
  preferencesCache?: { userId: string; settings: Record<string, unknown>; updatedAt?: string | null };
  wordCache?: WordCache;
  wordLookupCounts?: Record<string, number>;
  wordSrsMap?: Record<string, SrsRecord>;
}

function migrateSettings(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const settings = { ...(value as Record<string, unknown>) };
  if (!("vocabularyDecks" in settings)) {
    if ("vocabularyDesks" in settings) settings.vocabularyDecks = settings.vocabularyDesks;
    else if ("vocabularyBooks" in settings) settings.vocabularyDecks = settings.vocabularyBooks;
  }
  if (!("activeDeck" in settings)) {
    if ("activeDesk" in settings) settings.activeDeck = settings.activeDesk;
    else if ("activeBook" in settings) settings.activeDeck = settings.activeBook;
  }
  delete settings.vocabularyBooks;
  delete settings.activeBook;
  delete settings.vocabularyDesks;
  delete settings.activeDesk;
  return settings;
}

function migrateWords(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map(item => {
    if (!item || typeof item !== "object") return item;
    const word = { ...item } as Record<string, unknown>;
    if (!("deck" in word)) {
      if ("desk" in word) word.deck = word.desk;
      else if ("book" in word) word.deck = word.book;
    }
    delete word.book;
    delete word.desk;
    return word;
  });
}

function migrateLocal(values: Record<string, unknown>): Record<string, unknown> {
  const result = { ...values };
  if ("savedWords" in result) result.savedWords = migrateWords(result.savedWords);
  if ("pendingPreferences" in result) result.pendingPreferences = migrateSettings(result.pendingPreferences);
  if (result.preferencesCache && typeof result.preferencesCache === "object") {
    const cache = result.preferencesCache as Record<string, unknown>;
    result.preferencesCache = { ...cache, settings: migrateSettings(cache.settings) };
  }
  if (result.wordCache && typeof result.wordCache === "object") {
    const cache = result.wordCache as Record<string, unknown>;
    result.wordCache = { ...cache, words: migrateWords(cache.words) };
  }
  return result;
}

function preferenceKeys(defaults: Record<string, unknown>): string[] {
  return [...new Set([...Object.keys(defaults), "vocabularyBooks", "activeBook", "vocabularyDesks", "activeDesk"])];
}

export async function readLocal<T extends Record<string, unknown> = LocalStorageShape>(keys: ChromeStorageQuery): Promise<T> {
  const original = await chrome.storage.local.get(keys);
  const migrated = migrateLocal(original);
  for (const key of Object.keys(migrated)) {
    if (JSON.stringify(migrated[key]) !== JSON.stringify(original[key])) {
      await chrome.storage.local.set({ [key]: migrated[key] });
    }
  }
  return migrated as T;
}

export function writeLocal(values: Record<string, unknown>): Promise<void> {
  return chrome.storage.local.set(values);
}

export function removeLocal(keys: string | string[]): Promise<void> {
  return chrome.storage.local.remove(keys);
}

export async function readSync<T extends Record<string, unknown>>(defaults: T): Promise<T> {
  const original = await chrome.storage.sync.get(preferenceKeys(defaults));
  const migrated = migrateSettings(original) as Record<string, unknown>;
  if (JSON.stringify(migrated) !== JSON.stringify(original)) {
    await chrome.storage.sync.set(migrated);
    await chrome.storage.sync.remove(["activeBook", "vocabularyBooks", "activeDesk", "vocabularyDesks"]);
  }
  return { ...defaults, ...migrated } as T;
}

export function writeSync(values: Record<string, unknown>): Promise<void> {
  return chrome.storage.sync.set(values);
}

export function readSyncWithCallback<T extends Record<string, unknown>>(
  defaults: T,
  callback: (settings: T) => void,
): void {
  chrome.storage.sync.get(preferenceKeys(defaults), settings => {
    const migrated = migrateSettings(settings) as Record<string, unknown>;
    if (JSON.stringify(migrated) !== JSON.stringify(settings)) {
      void chrome.storage.sync.set(migrated).then(() =>
        chrome.storage.sync.remove(["activeBook", "vocabularyBooks", "activeDesk", "vocabularyDesks"]));
    }
    callback({ ...defaults, ...migrated } as T);
  });
}

export function onStorageChanged(
  listener: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void,
): void {
  chrome.storage.onChanged.addListener(listener);
}
