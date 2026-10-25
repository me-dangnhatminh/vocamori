import type { Session, SavedWord, PendingSentence, WordCache } from "./types";

export const STORAGE_KEYS = {
  session: "session",
  savedWords: "savedWords",
  pendingSentences: "pendingSentences",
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
  pendingPreferences?: Record<string, unknown>;
  preferencesCache?: { userId: string; settings: Record<string, unknown>; updatedAt?: string | null };
  wordCache?: WordCache;
  wordLookupCounts?: Record<string, number>;
  wordSrsMap?: Record<string, SrsRecord>;
}

export function readLocal<T extends Record<string, unknown> = LocalStorageShape>(keys: ChromeStorageQuery): Promise<T> {
  return chrome.storage.local.get(keys) as Promise<T>;
}

export function writeLocal(values: Record<string, unknown>): Promise<void> {
  return chrome.storage.local.set(values);
}

export function removeLocal(keys: string | string[]): Promise<void> {
  return chrome.storage.local.remove(keys);
}

export function readSync<T extends Record<string, unknown>>(defaults: T): Promise<T> {
  return chrome.storage.sync.get(defaults) as Promise<T>;
}

export function writeSync(values: Record<string, unknown>): Promise<void> {
  return chrome.storage.sync.set(values);
}

export function readSyncWithCallback<T extends Record<string, unknown>>(
  defaults: T,
  callback: (settings: T) => void,
): void {
  chrome.storage.sync.get(defaults, settings => callback(settings as T));
}

export function onStorageChanged(
  listener: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void,
): void {
  chrome.storage.onChanged.addListener(listener);
}
