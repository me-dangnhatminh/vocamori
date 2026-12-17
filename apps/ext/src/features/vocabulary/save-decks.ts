import {
  DEFAULT_DECK_NAME,
  isRecord,
  libraryDecks,
  readPreferenceSettings,
  resolveSaveDeck,
  type DataRecord,
  type SavedWord,
  type Session,
} from '@vocamori/shared';
import { apiRequest } from '../auth/session';
import { readLocal, STORAGE_KEYS, writeLocal } from '../../platform/storage';
import { syncPreferences } from '../preferences/background';
import { readPreferences, writePreferencePatch } from '../preferences/client';

type Sender = { id?: string; frameId?: number; url?: string; tab?: { url?: string } };
type Cache = { ownerId: string | null; decks: string[]; updatedAt: number };
let latestSelection = 0;
let selectionPreparations: Promise<unknown> = Promise.resolve();
let selectionWrites: Promise<unknown> = Promise.resolve();
let latestDeckFetch = 0;

export function invalidateSaveDeckFetch(): void {
  latestDeckFetch++;
}

function allowed(sender: Sender): boolean {
  if (sender.id !== chrome.runtime.id) return false;
  if (sender.url === chrome.runtime.getURL('popup.html') || sender.url === chrome.runtime.getURL('vocabulary.html'))
    return true;
  try {
    const url = new URL(sender.url || '');
    return (
      sender.frameId === 0 &&
      ['https:', 'http:'].includes(url.protocol) &&
      new URL(sender.tab?.url || '').origin === url.origin
    );
  } catch {
    return false;
  }
}

async function loadDecks(): Promise<{ decks: string[]; activeDeck: string; ownerId: string | null; offline: boolean }> {
  const {
    session,
    saveDeckCache,
    savedWords = [],
    preferencesCache,
    pendingPreferencesByOwner,
  } = await readLocal<{
    session?: Session;
    saveDeckCache?: Cache;
    savedWords?: SavedWord[];
    preferencesCache?: { userId: string; settings: DataRecord };
    pendingPreferencesByOwner?: Record<string, DataRecord>;
  }>([
    STORAGE_KEYS.session,
    STORAGE_KEYS.saveDeckCache,
    STORAGE_KEYS.savedWords,
    STORAGE_KEYS.preferencesCache,
    'pendingPreferencesByOwner',
  ]);
  const ownerId = session?.userId || null;
  const ownerWords = savedWords.filter((item) => (item.ownerId || null) === ownerId);
  const sync = await readPreferences();
  const pending = readPreferenceSettings(ownerId ? pendingPreferencesByOwner?.[ownerId] : undefined);
  const cached = readPreferenceSettings(preferencesCache?.userId === ownerId ? preferencesCache?.settings : undefined);
  const pendingDecks = pending.vocabularyDecks ?? [];
  let decks =
    saveDeckCache?.ownerId === ownerId && Array.isArray(saveDeckCache.decks)
      ? saveDeckCache.decks
      : [DEFAULT_DECK_NAME];
  let offline = false;
  if (session) {
    const fetchId = ++latestDeckFetch;
    try {
      const result = await apiRequest('/api/decks', {}, true, undefined, session.userId);
      if (Array.isArray(result.decks))
        decks = libraryDecks(
          [
            ...result.decks
              .filter(isRecord)
              .map((item) => item.name)
              .filter((name): name is string => typeof name === 'string'),
            ...pendingDecks,
          ],
          ownerWords,
        );
      if ((await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId !== ownerId)
        throw new Error('Account changed');
      if (fetchId === latestDeckFetch)
        await writeLocal({ [STORAGE_KEYS.saveDeckCache]: { ownerId, decks, updatedAt: Date.now() } });
    } catch {
      offline = true;
      decks = libraryDecks([...decks, ...(cached.vocabularyDecks ?? []), ...pendingDecks], ownerWords);
    }
  }
  if (!session) decks = libraryDecks(sync.vocabularyDecks, ownerWords);
  const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
  if ((current?.userId || null) !== ownerId) throw new Error('Account changed');
  const active = ownerId ? (pending.activeDeck ?? cached.activeDeck ?? DEFAULT_DECK_NAME) : sync.activeDeck;
  return { decks, activeDeck: resolveSaveDeck(decks, active), ownerId, offline };
}

export async function handleSaveDecks(message: DataRecord, sender: Sender): Promise<DataRecord> {
  if (!allowed(sender)) throw new Error('Unsupported page');
  const selection = message.type === 'select-save-deck' ? ++latestSelection : 0;
  const result = await loadDecks();
  if (message.type === 'list-save-decks') return result;
  if (message.type !== 'select-save-deck' || typeof message.deck !== 'string') throw new Error('Invalid deck');
  if (message.expectedOwnerId !== undefined && message.expectedOwnerId !== result.ownerId)
    throw new Error('Account changed');
  if (selection !== latestSelection) return { superseded: true };
  if (!result.decks.includes(message.deck)) throw new Error('Invalid deck');
  const deck = message.deck;
  const ensureOwner = async () => {
    const latest = await readLocal<{ session?: Session; preferencesCache?: { userId: string; settings: DataRecord } }>([
      STORAGE_KEYS.session,
      STORAGE_KEYS.preferencesCache,
    ]);
    if ((latest.session?.userId || null) === result.ownerId) return;
    const active =
      latest.preferencesCache?.userId === latest.session?.userId
        ? latest.preferencesCache?.settings.activeDeck
        : undefined;
    if (selection === latestSelection)
      await writePreferencePatch({
        activeDeck: readPreferenceSettings({ activeDeck: active }).activeDeck ?? DEFAULT_DECK_NAME,
      });
    throw new Error('Account changed');
  };
  const preparation = selectionPreparations
    .catch(() => {})
    .then(async () => {
      if (selection !== latestSelection) return false;
      await ensureOwner();
      if (selection !== latestSelection) return false;
      await writePreferencePatch({ activeDeck: deck });
      await ensureOwner();
      return selection === latestSelection;
    });
  selectionPreparations = preparation;
  if (!(await preparation)) return { superseded: true };
  const operation = selectionWrites
    .catch(() => {})
    .then(async () => {
      if (selection !== latestSelection) return { superseded: true };
      const current = await readLocal<{
        session?: Session;
        preferencesCache?: { userId: string; settings: DataRecord };
      }>([STORAGE_KEYS.session, STORAGE_KEYS.preferencesCache]);
      if ((current.session?.userId || null) !== result.ownerId) throw new Error('Account changed');
      if (selection !== latestSelection) return { superseded: true };
      if (result.ownerId) {
        const cache = current.preferencesCache?.userId === result.ownerId ? current.preferencesCache.settings : {};
        await writeLocal({
          [STORAGE_KEYS.preferencesCache]: { userId: result.ownerId, settings: { ...cache, activeDeck: deck } },
        });
      }
      if (selection !== latestSelection) return { superseded: true };
      try {
        await syncPreferences({ activeDeck: deck }, result.ownerId, () => selection === latestSelection);
        await ensureOwner();
        return selection === latestSelection ? { activeDeck: deck, pending: false } : { superseded: true };
      } catch {
        await ensureOwner();
        return selection === latestSelection
          ? { activeDeck: deck, pending: Boolean(result.ownerId) }
          : { superseded: true };
      }
    });
  selectionWrites = operation;
  return operation;
}
