import { migrateLegacyWords, normalizeLegacyDeckSettings } from '@vocamori/shared';
import type {
  Session,
  SavedWord,
  PendingSentence,
  PendingDeletion,
  PendingReview,
  SrsRecord,
  WordCache,
} from '@vocamori/shared';

export const STORAGE_KEYS = {
  session: 'session',
  ownerlessWordDecisions: 'ownerlessWordDecisions',
  bridgeSignedOutUsers: 'bridgeSignedOutUsers',
  savedWords: 'savedWords',
  pendingSentences: 'pendingSentences',
  pendingDeletions: 'pendingDeletions',
  pendingReviews: 'pendingReviews',
  pendingWordEdits: 'pendingWordEdits',
  rejectedSyncItems: 'rejectedSyncItems',
  pendingPreferences: 'pendingPreferences',
  pendingPreferencesByOwner: 'pendingPreferencesByOwner',
  preferencesCache: 'preferencesCache',
  preferencesOwner: 'preferencesOwner',
  wordCache: 'wordCache',
  wordLookupCounts: 'wordLookupCounts',
  wordSrsMap: 'wordSrsMap',
  studioCaptionTransfers: 'studioCaptionTransfers',
  saveDeckCache: 'saveDeckCache',
  pendingUndoDeletions: 'pendingUndoDeletions',
} as const;

export const MAX_PENDING_SENTENCES = 500;
export const SENTENCE_QUEUE_FULL = 'The sentence queue is full. Sign in and sync saved sentences before trying again.';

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
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return normalizeLegacyDeckSettings(value as Record<string, unknown>);
}

function migrateLocal(values: Record<string, unknown>): Record<string, unknown> {
  const result = { ...values };
  if ('savedWords' in result) result.savedWords = migrateLegacyWords(result.savedWords);
  if ('pendingPreferences' in result) result.pendingPreferences = migrateSettings(result.pendingPreferences);
  if (result.preferencesCache && typeof result.preferencesCache === 'object') {
    const cache = result.preferencesCache as Record<string, unknown>;
    result.preferencesCache = { ...cache, settings: migrateSettings(cache.settings) };
  }
  if (result.wordCache && typeof result.wordCache === 'object') {
    const cache = result.wordCache as Record<string, unknown>;
    result.wordCache = { ...cache, words: migrateLegacyWords(cache.words) };
  }
  return result;
}

const legacyPreferenceKeys = ['vocabularyBooks', 'activeBook', 'vocabularyDesks', 'activeDesk'];

function preferenceKeys(defaults: Record<string, unknown>): string[] {
  return [...Object.keys(defaults), ...legacyPreferenceKeys];
}

function migrateSync(original: Record<string, unknown>) {
  const stored = Object.fromEntries(Object.entries(original).filter(([, value]) => value !== undefined));
  const migrated = normalizeLegacyDeckSettings(stored);
  if (!legacyPreferenceKeys.some((key) => Object.hasOwn(stored, key))) return { migrated };
  const persist = async () => {
    await chrome.storage.sync.set(migrated);
    await chrome.storage.sync.remove(legacyPreferenceKeys);
  };
  return { migrated, persist };
}

export async function readLocal<T extends Record<string, unknown> = LocalStorageShape>(
  keys: ChromeStorageQuery,
): Promise<T> {
  const original = await chrome.storage.local.get(keys);
  const migrated = migrateLocal(original);
  for (const key of Object.keys(migrated)) {
    if (JSON.stringify(migrated[key]) !== JSON.stringify(original[key])) {
      await chrome.storage.local.set({ [key]: migrated[key] });
    }
  }
  return migrated as T;
}

// Serialize background read-modify-write operations on the offline word queue.
// A rejected operation must not prevent later operations from running.
let savedWordsMutation: Promise<unknown> = Promise.resolve();
export function withSavedWordsMutation<T>(operation: () => Promise<T>): Promise<T> {
  const result = savedWordsMutation.then(operation, operation);
  savedWordsMutation = result.catch(() => undefined);
  return result;
}

let syncQueueMutation: Promise<unknown> = Promise.resolve();
export function withSyncQueueMutation<T>(operation: () => Promise<T>): Promise<T> {
  const result = syncQueueMutation.then(operation, operation);
  syncQueueMutation = result.catch(() => undefined);
  return result;
}

// Session transitions and preference ownership checks must be indivisible.
// Keep network requests outside this critical section.
let sessionMutation: Promise<unknown> = Promise.resolve();
export function withSessionMutation<T>(operation: () => Promise<T>): Promise<T> {
  const result = sessionMutation.then(operation, operation);
  sessionMutation = result.catch(() => undefined);
  return result;
}

export function writeLocal(values: Record<string, unknown>): Promise<void> {
  return chrome.storage.local.set(values);
}

export function removeLocal(keys: string | string[]): Promise<void> {
  return chrome.storage.local.remove(keys);
}

export async function readSync<T extends Record<string, unknown>>(defaults: T): Promise<T> {
  const original = await chrome.storage.sync.get(preferenceKeys(defaults));
  const { migrated, persist } = migrateSync(original);
  await persist?.();
  return { ...defaults, ...migrated } as T;
}

export function writeSync(values: Record<string, unknown>): Promise<void> {
  return chrome.storage.sync.set(values);
}

export function removeSync(key: string): Promise<void> {
  return chrome.storage.sync.remove(key);
}

export function readSyncWithCallback<T extends Record<string, unknown>>(
  defaults: T,
  callback: (settings: T) => void,
): void {
  chrome.storage.sync.get(preferenceKeys(defaults), (settings) => {
    const { migrated, persist } = migrateSync(settings);
    void persist?.().catch(() => {});
    callback({ ...defaults, ...migrated } as T);
  });
}

export function onStorageChanged(
  listener: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void,
): () => void {
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
