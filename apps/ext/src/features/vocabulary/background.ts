import { API_BASE_URL } from '../../platform/api';
import { isExtensionPanel, isWebPage } from '../../platform/messaging/sender';
import { broadcastTabMessage } from '../../platform/messaging';
import { apiRequest } from '../auth/session';
import { checkLookupSite } from '../translation/selection-requests';
import {
  isSupportedLanguageCode,
  canUndo,
  computeSm2Review,
  parseReviewSchedule,
  isRecord,
  libraryDecks,
  vocabularyIdentity,
  confirmsWordSave,
  type DataRecord,
  type PendingDeletion,
  type PendingReview,
  type PendingUndoDeletion,
  type SavedWord,
  type Session,
  type SrsRecord,
  type WordCache,
} from '@vocamori/shared';
import {
  STORAGE_KEYS,
  readLocal,
  withSavedWordsMutation,
  withSessionMutation,
  withSyncQueueMutation,
  writeLocal,
} from '../../platform/storage';
import { syncPreferences, withPreferencesSyncMutation } from '../preferences/background';
import { quarantineRejected } from './rejected-sync';
import { invalidateSaveDeckFetch } from './save-decks';

type Sender = { url?: string; tab?: { id?: number; url?: string } };
type Message = DataRecord & {
  type?: string;
  item?: unknown;
  word?: unknown;
  deck?: unknown;
  id?: unknown;
  grade?: unknown;
};
type PendingWordEdit = {
  mutationId: string;
  id: string;
  word: string;
  ownerId: string;
  editedAt: number;
  context: string;
  translation: string;
};

const WORD_ID = /^[0-9a-f-]{36}$/i;
const SINGLE_WORD = /^\p{L}[\p{L}\p{M}'’\-]*$/u;

function wordIdentity(
  item: Pick<SavedWord, 'word' | 'sourceLanguage' | 'lemma' | 'partOfSpeech' | 'targetLanguage'>,
): string {
  return vocabularyIdentity(item);
}

const inFlightWordSaves = new Set<string>();
type WordSaveClaim = { ownerId: string; identity: string };
const saveKey = (owner: string, identity: string) => `${owner}\u0000${identity}`;
export function isWordSaveInFlight(owner: string | null, identity: string): boolean {
  return owner !== null && inFlightWordSaves.has(saveKey(owner, identity));
}

function localReviewKey(owner: string | null, identity: string) {
  return `local:${JSON.stringify([owner, identity])}`;
}

function legacyReviewKey(owner: string | null, word: string) {
  return owner ? `${owner}:local:${word.toLocaleLowerCase()}` : `anonymous:${word.toLocaleLowerCase()}`;
}

async function attachSrsToWords(words: SavedWord[], owner: string | null): Promise<SavedWord[]> {
  try {
    return await withSyncQueueMutation(async () => {
      const {
        wordSrsMap = {},
        session,
        pendingReviews = [],
      } = await readLocal<{
        wordSrsMap?: Record<string, SrsRecord>;
        session?: Session;
        pendingReviews?: PendingReview[];
      }>([STORAGE_KEYS.wordSrsMap, STORAGE_KEYS.session, STORAGE_KEYS.pendingReviews]);
      if ((session?.userId || null) !== owner) return [];
      if (!wordSrsMap || typeof wordSrsMap !== 'object') return words;
      let changed = false;
      const ambiguous = new Set<string>();
      const seen = new Set<string>();
      for (const item of words) {
        if (item.id) continue;
        const surface = item.word.toLocaleLowerCase();
        if (seen.has(surface)) ambiguous.add(surface);
        seen.add(surface);
      }
      const merged = words.map((item) => {
        const key = owner && item.id ? `${owner}:${item.id}` : localReviewKey(owner, wordIdentity(item));
        if (!item.id && !ambiguous.has(item.word.toLocaleLowerCase())) {
          const legacy = legacyReviewKey(owner, item.word);
          if (wordSrsMap[legacy]) {
            wordSrsMap[key] ??= wordSrsMap[legacy];
            delete wordSrsMap[legacy];
            changed = true;
          }
        }
        const local = wordSrsMap[key];
        const remote = item.srs;
        if (
          local &&
          session &&
          pendingReviews.some((review) => review.ownerId === session.userId && review.wordId === item.id)
        )
          return { ...item, srs: local };
        if (remote && (!local || (remote.lastReviewedAt || 0) >= (local.lastReviewedAt || 0))) {
          if (!local || (remote.lastReviewedAt || 0) > (local.lastReviewedAt || 0)) {
            wordSrsMap[key] = remote as SrsRecord;
            changed = true;
          }
          return item;
        }
        return local ? { ...item, srs: local } : item;
      });
      if (changed) await writeLocal({ [STORAGE_KEYS.wordSrsMap]: wordSrsMap });
      return merged;
    });
  } catch {
    return words;
  }
}

async function pendingWords(ownerId: string | null): Promise<SavedWord[]> {
  const { savedWords = [] } = await readLocal<{ savedWords?: SavedWord[] }>(STORAGE_KEYS.savedWords);
  return Array.isArray(savedWords) ? savedWords.filter((item) => (item.ownerId || null) === ownerId) : [];
}

async function hideUndoWords(words: SavedWord[], ownerId: string | null): Promise<SavedWord[]> {
  const { pendingUndoDeletions = [] } = await readLocal<{ pendingUndoDeletions?: PendingUndoDeletion[] }>({
    [STORAGE_KEYS.pendingUndoDeletions]: [],
  });
  return words.filter(
    (word) =>
      !pendingUndoDeletions.some(
        (item) =>
          item.ownerId === ownerId &&
          (item.wordId && word.id
            ? item.wordId === word.id
            : item.wordIdentity
              ? item.wordIdentity === wordIdentity(word)
              : !item.wordId &&
                item.word.toLocaleLowerCase() === word.word.toLocaleLowerCase() &&
                (!item.targetLanguage || item.targetLanguage === word.targetLanguage)),
      ),
  );
}

async function queueWord(
  item: SavedWord,
  ownerId?: string,
  cancelUndo = false,
  preservePending = false,
): Promise<string> {
  const perform = async () => {
    const {
      session,
      savedWords = [],
      pendingUndoDeletions = [],
      pendingWordEdits = [],
    } = await readLocal<{
      session?: Session;
      savedWords?: SavedWord[];
      pendingUndoDeletions?: PendingUndoDeletion[];
      pendingWordEdits?: PendingWordEdit[];
    }>([
      STORAGE_KEYS.session,
      STORAGE_KEYS.savedWords,
      STORAGE_KEYS.pendingUndoDeletions,
      STORAGE_KEYS.pendingWordEdits,
    ]);
    if ((session?.userId || null) !== (ownerId || null)) throw new Error('Account changed');
    const identity = wordIdentity(item);
    const own = pendingUndoDeletions.filter(
      (entry) => entry.ownerId === (ownerId || null) && (!entry.wordIdentity || entry.wordIdentity === identity),
    );
    if (cancelUndo && own.some((entry) => !entry.wordIdentity || !canUndo(entry, Date.now())))
      throw new Error('Finish the pending deletion before saving this word.');
    const entries = Array.isArray(savedWords) ? savedWords : [];
    const existing = preservePending
      ? entries.find((entry) => (entry.ownerId || null) === (ownerId || null) && wordIdentity(entry) === identity)
      : undefined;
    if (existing) item = { ...existing, deck: item.deck, savedAt: item.savedAt };
    if (preservePending && item.id) {
      const latestEdit = pendingWordEdits
        .filter((edit) => edit.ownerId === ownerId && edit.id === item.id)
        .sort((a, b) => b.editedAt - a.editedAt)[0];
      if (latestEdit && (!existing || latestEdit.editedAt >= existing.savedAt))
        item = { ...item, context: latestEdit.context, translation: latestEdit.translation };
    }
    item.ownerId = ownerId || null;
    item.queueMutationId = crypto.randomUUID();
    const other = entries.filter(
      (entry) => (entry.ownerId || null) !== item.ownerId || wordIdentity(entry) !== wordIdentity(item),
    );
    await writeLocal({
      [STORAGE_KEYS.savedWords]: [item, ...other],
      ...(cancelUndo
        ? {
            [STORAGE_KEYS.pendingUndoDeletions]: pendingUndoDeletions.filter(
              (entry) => entry.ownerId !== (ownerId || null) || entry.wordIdentity !== identity,
            ),
          }
        : {}),
    });
    return item.queueMutationId;
  };
  // Rejected-word processing takes these locks in the same order.
  return withSavedWordsMutation(() => (preservePending ? withSyncQueueMutation(perform) : perform()));
}

export async function fetchAllWordsFromApi(expectedOwner?: string): Promise<SavedWord[]> {
  const userId = expectedOwner ?? (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId;
  const words: SavedWord[] = [];
  const seenCursors = new Set<string>();
  let offset: number | null = 0;
  let cursor: string | null = null;
  while (offset !== null) {
    const result: DataRecord = await apiRequest(
      cursor ? `/api/words?cursor=${encodeURIComponent(cursor)}` : `/api/words?offset=${offset}`,
      {},
      true,
      undefined,
      userId,
    );
    if (!Array.isArray(result.words)) throw new Error('Invalid vocabulary response');
    words.push(...(result.words as SavedWord[]));
    if (typeof result.nextCursor === 'string' && result.nextCursor) {
      if (seenCursors.has(result.nextCursor)) throw new Error('Invalid vocabulary cursor');
      seenCursors.add(result.nextCursor);
      cursor = result.nextCursor;
      continue;
    }
    if (cursor) break;
    const next = result.nextOffset;
    if (next !== null && next !== undefined && (!Number.isSafeInteger(next) || Number(next) <= offset)) {
      throw new Error('Invalid vocabulary cursor');
    }
    offset = typeof next === 'number' ? next : null;
  }
  return words;
}

async function removeQueued<T extends SavedWord | PendingDeletion | PendingReview>(
  key: string,
  entry: T,
  matches: (a: T, b: T) => boolean,
): Promise<void> {
  const remove = async () => {
    const data = await readLocal<Record<string, T[]>>({ [key]: [] });
    await writeLocal({ [key]: (data[key] || []).filter((item) => !matches(item, entry)) });
  };
  if (key === STORAGE_KEYS.savedWords || key === STORAGE_KEYS.pendingDeletions) await withSavedWordsMutation(remove);
  else await withSyncQueueMutation(remove);
}

// Coalesce concurrent worker events, then take a fresh snapshot if another
// caller queued work during the current pass, even if that pass failed.
function singleFlightWithRerun(run: () => Promise<void>): () => Promise<void> {
  let inFlight: Promise<void> | null = null;
  let queued: Promise<void> | null = null;
  const start = () => {
    const task = Promise.resolve().then(run);
    inFlight = task;
    const clear = () => {
      if (inFlight === task && !queued) inFlight = null;
    };
    void task.then(clear, clear);
    return task;
  };
  return () => {
    if (!inFlight) return start();
    if (!queued) {
      queued = inFlight
        .catch(() => undefined)
        .then(() => {
          queued = null;
          return start();
        });
    }
    return queued;
  };
}

// One sync pass can serve multiple callers. Report each active grade's own
// confirmation, even if a later grade in the same pass fails or supersedes it.
const activeReviews = new Map<string, SrsRecord | null | undefined>();

async function flushPendingReviews(): Promise<void> {
  const { session, pendingReviews = [] } = await readLocal<{ session?: Session; pendingReviews?: PendingReview[] }>([
    STORAGE_KEYS.session,
    STORAGE_KEYS.pendingReviews,
  ]);
  if (!session) return;
  for (const review of pendingReviews
    .filter((item) => item.ownerId === session.userId)
    .sort((a, b) => a.reviewedAt - b.reviewedAt)) {
    let confirmed: SrsRecord | null;
    try {
      const result = await apiRequest<DataRecord>(
        '/api/reviews',
        {
          method: 'POST',
          body: JSON.stringify({
            wordId: review.wordId,
            grade: review.grade,
            clientMutationId: review.clientMutationId,
          }),
        },
        true,
        undefined,
        session.userId,
      );
      confirmed = parseReviewSchedule(result.review, review.wordId);
      if (!confirmed) throw new Error('Invalid review');
    } catch (error) {
      if (!isRecord(error) || error.status !== 404 || error.message !== 'Word not found') throw error;
      confirmed = null;
    }
    await withSyncQueueMutation(async () => {
      const { wordSrsMap = {}, pendingReviews = [] } = await readLocal<{
        wordSrsMap?: Record<string, SrsRecord>;
        pendingReviews?: PendingReview[];
      }>([STORAGE_KEYS.wordSrsMap, STORAGE_KEYS.pendingReviews]);
      const remaining = pendingReviews.filter(
        (item) => item.ownerId !== review.ownerId || item.clientMutationId !== review.clientMutationId,
      );
      const updates: Record<string, unknown> = { [STORAGE_KEYS.pendingReviews]: remaining };
      if (!remaining.some((item) => item.ownerId === review.ownerId && item.wordId === review.wordId)) {
        const key = `${review.ownerId}:${review.wordId}`;
        if (confirmed) wordSrsMap[key] = confirmed;
        else delete wordSrsMap[key];
        updates[STORAGE_KEYS.wordSrsMap] = wordSrsMap;
      }
      await writeLocal(updates);
      const activeKey = `${review.ownerId}:${review.clientMutationId}`;
      if (activeReviews.has(activeKey)) activeReviews.set(activeKey, confirmed);
    });
  }
}

export const syncPendingReviews = singleFlightWithRerun(flushPendingReviews);

async function overlayPendingWords(remote: SavedWord[], ownerId: string): Promise<SavedWord[]> {
  const {
    savedWords = [],
    pendingDeletions = [],
    pendingWordEdits = [],
  } = await readLocal<{
    savedWords?: SavedWord[];
    pendingDeletions?: PendingDeletion[];
    pendingWordEdits?: PendingWordEdit[];
  }>({ [STORAGE_KEYS.savedWords]: [], [STORAGE_KEYS.pendingDeletions]: [], [STORAGE_KEYS.pendingWordEdits]: [] });
  const visible = new Map(remote.map((item) => [wordIdentity(item), item]));
  const actions = [
    ...savedWords
      .filter((item) => item.ownerId === ownerId)
      .map((item) => ({ kind: 'save' as const, at: item.savedAt, item })),
    ...pendingDeletions
      .filter((item) => item.ownerId === ownerId)
      .map((item) => ({ kind: 'delete' as const, at: item.deletedAt, item })),
    ...pendingWordEdits
      .filter((item) => item.ownerId === ownerId)
      .map((item) => ({ kind: 'edit' as const, at: item.editedAt, item })),
  ].sort((a, b) => a.at - b.at);
  for (const action of actions) {
    if (action.kind === 'save') {
      const identity = wordIdentity(action.item);
      const previous = visible.get(identity);
      if (action.item.id && previous) {
        if (previous.id === action.item.id)
          visible.set(identity, { ...previous, deck: action.item.deck, queueMutationId: action.item.queueMutationId });
        continue;
      }
      visible.set(identity, {
        ...action.item,
        ...(previous?.id ? { id: previous.id } : {}),
        ...(previous?.revision ? { revision: previous.revision } : {}),
      });
    } else if (action.kind === 'edit') {
      for (const [key, existing] of visible)
        if (existing.id === action.item.id)
          visible.set(key, { ...existing, context: action.item.context, translation: action.item.translation });
    } else {
      for (const [key, existing] of visible) {
        const matches = action.item.id
          ? existing.id === action.item.id
          : action.item.wordIdentity
            ? wordIdentity(existing) === action.item.wordIdentity
            : existing.word.toLocaleLowerCase() === action.item.word.toLocaleLowerCase() &&
              (!action.item.targetLanguage || existing.targetLanguage === action.item.targetLanguage);
        if (matches) visible.delete(key);
      }
    }
  }
  return [...visible.values()];
}

async function flushPending(): Promise<void> {
  const {
    session,
    savedWords = [],
    pendingDeletions = [],
    pendingWordEdits = [],
  } = await readLocal<{
    session?: Session;
    savedWords?: Array<SavedWord & { deletionId?: string }>;
    pendingDeletions?: PendingDeletion[];
    pendingWordEdits?: PendingWordEdit[];
  }>([STORAGE_KEYS.session, STORAGE_KEYS.savedWords, STORAGE_KEYS.pendingDeletions, STORAGE_KEYS.pendingWordEdits]);
  if (!session) return;
  const actions = [
    ...savedWords
      .filter((item) => item.ownerId === session.userId)
      .map((item) => ({ kind: 'save' as const, at: item.savedAt, item })),
    ...pendingDeletions
      .filter((item) => item.ownerId === session.userId)
      .map((item) => ({ kind: 'delete' as const, at: item.deletedAt, item })),
    ...pendingWordEdits
      .filter((item) => item.ownerId === session.userId)
      .map((item) => ({ kind: 'edit' as const, at: item.editedAt, item })),
  ].sort((a, b) => a.at - b.at);
  for (let index = 0; index < actions.length;) {
    const action = actions[index]!;
    const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
    if (current?.userId !== session.userId) return;
    if (action.kind === 'save') {
      const batch: SavedWord[] = [];
      // A cached entry with an ID is a Deck move. Only new captures can be
      // batched as upserts. A move must never recreate a deleted row.
      while (index < actions.length && batch.length < 500) {
        const next = actions[index]!;
        if (next.kind !== 'save') break;
        // Keep explicit re-saves separate so their confirmation can only apply
        // to that one deleted identity, even when other captures are queued.
        const single = next.item.id || next.item.deletionId;
        if (batch.length && single) break;
        batch.push(next.item);
        index++;
        if (single) break;
      }
      const priorClaims = new Set<string>();
      const ready = await withSavedWordsMutation(async () => {
        const state = await readLocal<{
          session?: Session;
          savedWords?: SavedWord[];
          pendingUndoDeletions?: PendingUndoDeletion[];
          pendingWordSaveClaims?: WordSaveClaim[];
        }>([STORAGE_KEYS.session, STORAGE_KEYS.savedWords, STORAGE_KEYS.pendingUndoDeletions, 'pendingWordSaveClaims']);
        if (state.session?.userId !== session.userId) return [];
        const selected = new Set<string>();
        const eligible = batch.filter((item) => {
          const identity = wordIdentity(item);
          const valid =
            !selected.has(identity) &&
            !isWordSaveInFlight(session.userId, identity) &&
            !(state.pendingUndoDeletions || []).some(
              (entry) => entry.ownerId === session.userId && entry.wordIdentity === identity,
            ) &&
            (state.savedWords || []).some(
              (entry) =>
                entry.ownerId === session.userId &&
                wordIdentity(entry) === identity &&
                (item.queueMutationId
                  ? entry.queueMutationId === item.queueMutationId
                  : !entry.queueMutationId && entry.savedAt === item.savedAt),
            );
          if (valid) selected.add(identity);
          return valid;
        });
        if (eligible.length) {
          const claims = [...(state.pendingWordSaveClaims || [])];
          const keys = new Set(claims.map((claim) => saveKey(claim.ownerId, claim.identity)));
          for (const item of eligible) {
            const identity = wordIdentity(item),
              key = saveKey(session.userId, identity);
            if (keys.has(key)) priorClaims.add(key);
            else {
              claims.push({ ownerId: session.userId, identity });
              keys.add(key);
            }
          }
          await writeLocal({ pendingWordSaveClaims: claims });
        }
        for (const item of eligible) inFlightWordSaves.add(saveKey(session.userId, wordIdentity(item)));
        return eligible;
      });
      if (!ready.length) continue;
      const complete = async (item: SavedWord, confirmed = true) =>
        withSavedWordsMutation(async () => {
          const {
            savedWords = [],
            pendingWordSaveClaims = [],
            wordCache,
          } = await readLocal<{
            savedWords?: SavedWord[];
            pendingWordSaveClaims?: WordSaveClaim[];
            wordCache?: WordCache;
          }>([STORAGE_KEYS.savedWords, 'pendingWordSaveClaims', STORAGE_KEYS.wordCache]);
          const identity = wordIdentity(item);
          const remaining = savedWords.filter(
            (entry) =>
              !(
                entry.ownerId === item.ownerId &&
                wordIdentity(entry) === identity &&
                (item.queueMutationId
                  ? entry.queueMutationId === item.queueMutationId
                  : !entry.queueMutationId && entry.savedAt === item.savedAt)
              ),
          );
          const hasNewer = remaining.some(
            (entry) => entry.ownerId === session.userId && wordIdentity(entry) === identity,
          );
          const values: DataRecord = {
            [STORAGE_KEYS.savedWords]: remaining,
            pendingWordSaveClaims: hasNewer
              ? pendingWordSaveClaims
              : pendingWordSaveClaims.filter(
                  (claim) => claim.ownerId !== session.userId || claim.identity !== identity,
                ),
          };
          if (confirmed && wordCache?.userId === session.userId && Array.isArray(wordCache.terms)) {
            // Keep the confirmed term visible after removing its queued copy.
            values[STORAGE_KEYS.wordCache] = { ...wordCache, terms: uniqueTerms([wordCache.terms, [item.word]]) };
          }
          await writeLocal(values);
        });
      try {
        const move = ready[0]!;
        if (move.id) {
          try {
            const response = await apiRequest(
              `/api/words/${move.id}`,
              { method: 'PATCH', body: JSON.stringify({ deck: move.deck }) },
              true,
              undefined,
              session.userId,
            );
            if (isRecord(response.word) && response.word.id === move.id)
              await updateWordCache('save', move.word, response.word as unknown as SavedWord, session.userId);
            await complete(move);
          } catch (error) {
            if (!isRecord(error) || ![400, 404, 409].includes(Number(error.status))) throw error;
            await quarantineRejected(
              'word',
              session.userId,
              move as unknown as DataRecord,
              error.status === 404 ? 'Word no longer exists. Deck move was not applied.' : 'Invalid Deck move',
            );
            await complete(move, false);
          }
          continue;
        }
        const result = await apiRequest(
          '/api/words',
          { method: 'POST', body: JSON.stringify({ words: ready }) },
          true,
          undefined,
          session.userId,
        );
        if (!confirmsWordSave(result, ready.length)) throw new Error('Unconfirmed vocabulary save.');
        for (const item of ready) await complete(item);
      } catch (error) {
        if (!isRecord(error) || (error.status !== 400 && error.status !== 409)) throw error;
        const rejectSave = async (item: SavedWord, itemError: unknown) => {
          if (!isRecord(itemError)) throw itemError;
          if (itemError.status === 409 && typeof itemError.deletionId === 'string') {
            await quarantineRejected(
              'word',
              session.userId,
              item as unknown as DataRecord,
              'Word was deleted. Save again to start a new review schedule.',
              { identity: wordIdentity(item), deletionId: itemError.deletionId },
            );
            await broadcastHighlights();
            return;
          }
          if (itemError.status !== 400) throw itemError;
          await quarantineRejected('word', session.userId, item as unknown as DataRecord, 'Invalid word');
          // A first-attempt 400 cannot have committed. A prior unresolved POST,
          // however, may have succeeded and must remain guarded until replay.
          const identity = wordIdentity(item);
          if (!priorClaims.has(saveKey(session.userId, identity)))
            await withSavedWordsMutation(async () => {
              const { pendingWordSaveClaims = [] } = await readLocal<{ pendingWordSaveClaims?: WordSaveClaim[] }>(
                'pendingWordSaveClaims',
              );
              await writeLocal({
                pendingWordSaveClaims: pendingWordSaveClaims.filter(
                  (claim) => claim.ownerId !== session.userId || claim.identity !== identity,
                ),
              });
            });
        };
        // A single-item rejection already identifies the affected word.
        if (ready.length === 1) await rejectSave(ready[0]!, error);
        else
          for (const item of ready) {
            try {
              const result = await apiRequest(
                '/api/words',
                { method: 'POST', body: JSON.stringify({ words: [item] }) },
                true,
                undefined,
                session.userId,
              );
              if (!confirmsWordSave(result)) throw new Error('Unconfirmed vocabulary save.');
              await complete(item);
            } catch (itemError) {
              await rejectSave(item, itemError);
            }
          }
      } finally {
        for (const item of ready) inFlightWordSaves.delete(saveKey(session.userId, wordIdentity(item)));
      }
    } else if (action.kind === 'edit') {
      try {
        const result = await apiRequest(
          `/api/words/${action.item.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ context: action.item.context, translation: action.item.translation }),
          },
          true,
          undefined,
          session.userId,
        );
        if (isRecord(result.word) && result.word.id === action.item.id)
          await updateWordCache('save', action.item.word, result.word as unknown as SavedWord, session.userId);
      } catch (error) {
        if (!isRecord(error) || ![400, 404, 409].includes(Number(error.status))) throw error;
        await quarantineRejected(
          'edit',
          session.userId,
          action.item as unknown as DataRecord,
          error.status === 404 ? 'Word no longer exists. Edit was not applied.' : 'Invalid word update',
        );
        index++;
        continue;
      }
      await withSyncQueueMutation(async () => {
        const latest = await readLocal<{ pendingWordEdits?: PendingWordEdit[] }>({
          [STORAGE_KEYS.pendingWordEdits]: [],
        });
        await writeLocal({
          [STORAGE_KEYS.pendingWordEdits]: (latest.pendingWordEdits || []).filter(
            (item) => item.mutationId !== action.item.mutationId,
          ),
        });
      });
      index++;
    } else {
      const remove = () =>
        removeQueued<PendingDeletion>(STORAGE_KEYS.pendingDeletions, action.item, (a, b) =>
          b.operationId
            ? a.operationId === b.operationId
            : a.word === b.word && a.deletedAt === b.deletedAt && a.ownerId === b.ownerId,
        );
      const restore = async (message: string): Promise<never> => {
        await withSavedWordsMutation(async () => {
          const { pendingDeletions = [], undoDeletionNotices = [] } = await readLocal<{
            pendingDeletions?: PendingDeletion[];
            undoDeletionNotices?: Array<{ id: string; ownerId: string | null; word: string; message: string }>;
          }>([STORAGE_KEYS.pendingDeletions, 'undoDeletionNotices']);
          const matches = (entry: PendingDeletion) =>
            action.item.operationId
              ? entry.operationId === action.item.operationId
              : entry.word === action.item.word &&
                entry.deletedAt === action.item.deletedAt &&
                entry.ownerId === action.item.ownerId;
          const id = action.item.operationId || crypto.randomUUID();
          await writeLocal({
            [STORAGE_KEYS.pendingDeletions]: pendingDeletions.filter((entry) => !matches(entry)),
            undoDeletionNotices: [
              ...undoDeletionNotices.filter((entry) => entry.id !== id),
              { id, ownerId: action.item.ownerId, word: action.item.word, message },
            ].slice(-100),
          });
        });
        await broadcastHighlights();
        throw new Error(message);
      };
      if (!action.item.id || !action.item.revision) {
        return restore('A previous deletion could not be verified and was restored. Refresh and try again.');
      }
      try {
        await apiRequest(
          `/api/words/${action.item.id}?revision=${encodeURIComponent(action.item.revision)}`,
          { method: 'DELETE' },
          true,
          undefined,
          session.userId,
        );
      } catch (error) {
        if (isRecord(error) && error.status === 409)
          await restore('This word changed after deletion was requested and was restored. Refresh and try again.');
        if (!isRecord(error) || error.status !== 404) throw error;
      }
      await remove();
      await updateWordCache(
        'remove',
        action.item.word,
        { id: action.item.id, revision: action.item.revision },
        session.userId,
      );
      index++;
    }
  }
  await syncPendingReviews();
}

export const syncPending = singleFlightWithRerun(flushPending);

function uniqueTerms(groups: string[][]): string[] {
  const unique = new Map<string, string>();
  for (const term of groups.flat()) {
    const key = typeof term === 'string' ? term.trim().toLocaleLowerCase() : '';
    if (key && !unique.has(key)) unique.set(key, term);
  }
  return [...unique.values()];
}

async function visibleTerms(
  terms: string[],
  pending: SavedWord[],
  ownerId: string | null,
  scope?: { target: string; local: SavedWord[] },
): Promise<string[]> {
  const { pendingDeletions = [] } = await readLocal<{ pendingDeletions?: PendingDeletion[] }>({
    [STORAGE_KEYS.pendingDeletions]: [],
  });
  const {
    pendingUndoDeletions = [],
    wordCache,
    session,
  } = await readLocal<{
    pendingUndoDeletions?: PendingUndoDeletion[];
    wordCache?: WordCache;
    session?: Session;
  }>([STORAGE_KEYS.pendingUndoDeletions, ...(scope ? [] : [STORAGE_KEYS.wordCache]), STORAGE_KEYS.session]);
  if ((session?.userId || null) !== ownerId) return [];
  const known = [...pending, ...(scope?.local ?? (wordCache?.userId === ownerId ? wordCache.words : []))];
  const latestSave = new Map<string, number>();
  const latestRemoval = new Map<string, number>();
  const matches = (item: PendingDeletion | PendingUndoDeletion) =>
    item.ownerId === ownerId && (!scope || !item.targetLanguage || item.targetLanguage === scope.target);
  for (const item of pending) {
    const key = item.word.toLocaleLowerCase();
    latestSave.set(key, Math.max(latestSave.get(key) ?? 0, item.savedAt || 0));
  }
  for (const item of pendingDeletions.filter(matches)) {
    const key = item.word.toLocaleLowerCase();
    latestRemoval.set(key, Math.max(latestRemoval.get(key) ?? 0, item.deletedAt));
  }
  const staged = pendingUndoDeletions.filter(matches);
  return uniqueTerms([terms, pending.map((item) => item.word)]).filter((term) => {
    const key = term.toLocaleLowerCase();
    if (staged.length) {
      const undo = staged.filter((item) => item.word.toLocaleLowerCase() === key);
      if (undo.length && !hasRemainingWord(known, undo, key)) return false;
    }
    return !latestRemoval.has(key) || latestRemoval.get(key)! < (latestSave.get(key) ?? 0);
  });
}

function hasRemainingWord(words: SavedWord[], undo: PendingUndoDeletion[], key: string): boolean {
  return words.some(
    (word) =>
      word.word.toLocaleLowerCase() === key &&
      !undo.some((item) =>
        item.wordId && word.id
          ? item.wordId === word.id
          : item.wordIdentity
            ? item.wordIdentity === wordIdentity(word)
            : !item.wordId && (!item.targetLanguage || item.targetLanguage === word.targetLanguage),
      ),
  );
}

let activeTermsRequest: Promise<string[]> | null = null;
let activeTermsUserId = '';
async function remoteTerms(userId: string): Promise<string[]> {
  if (activeTermsRequest && activeTermsUserId === userId) return activeTermsRequest;
  activeTermsUserId = userId;
  const request = (async () => {
    await syncPending();
    const result = await apiRequest<DataRecord>('/api/words?view=terms', {}, true, undefined, userId);
    return Array.isArray(result.words) ? result.words.filter((word): word is string => typeof word === 'string') : [];
  })();
  activeTermsRequest = request;
  try {
    return await request;
  } finally {
    if (activeTermsRequest === request) activeTermsRequest = null;
  }
}

// A scoped spelling snapshot is shared across YouTube tabs. Reconcile the
// local edit queue on each notification without reloading the remote library.
let captionSnapshot: { key: string; until: number; groups: Promise<string[][]> } | undefined;
export function clearCaptionVocabulary() {
  captionSnapshot = undefined;
}
export async function captionVocabulary(message: DataRecord, sender: ChromeMessageSender) {
  const { sourceLanguage, targetLanguage } = message;
  if (
    !sender.tab?.url?.startsWith('https://www.youtube.com/watch?') ||
    sender.frameId ||
    !isSupportedLanguageCode(sourceLanguage) ||
    !isSupportedLanguageCode(targetLanguage)
  )
    throw new Error('Unsupported page');
  await checkLookupSite(sender);
  const owner = (await readLocal(STORAGE_KEYS.session)).session?.userId ?? null;
  const matches = (item: SavedWord) =>
    (item.sourceLanguage || 'en') === sourceLanguage && (item.targetLanguage || 'vi') === targetLanguage;
  let remote: string[][] = [];
  if (owner) {
    const key = JSON.stringify([owner, sourceLanguage, targetLanguage]);
    if (captionSnapshot?.key !== key || captionSnapshot.until <= Date.now()) {
      const path =
        '/api/words?view=caption-terms&sourceLanguage=' +
        encodeURIComponent(sourceLanguage) +
        '&targetLanguage=' +
        encodeURIComponent(targetLanguage);
      const groups = apiRequest<DataRecord>(path, {}, true, undefined, owner).then((data) => {
        if (!Array.isArray(data.groups)) throw new Error('Invalid caption terms');
        return data.groups.filter(
          (group): group is string[] =>
            Array.isArray(group) && group.length > 0 && group.every((w) => typeof w === 'string'),
        );
      });
      captionSnapshot = { key, until: Date.now() + 300000, groups };
    }
    const snapshot = captionSnapshot;
    try {
      remote = await snapshot.groups;
    } catch {
      if (captionSnapshot === snapshot) captionSnapshot = undefined;
    }
  }
  const { session, wordCache } = await readLocal([STORAGE_KEYS.session, STORAGE_KEYS.wordCache]);
  if ((session?.userId ?? null) !== owner) return { groups: [] };
  const local =
    owner && wordCache?.userId === owner && Array.isArray(wordCache.words) ? wordCache.words.filter(matches) : [];
  const pending = (await pendingWords(owner)).filter(matches);
  const words = await visibleTerms([...remote.map((group) => group[0]!), ...local.map((w) => w.word)], pending, owner, {
    target: targetLanguage,
    local,
  });
  const visible = new Set(words.map((w) => w.toLowerCase()));
  const groups = remote.filter((group) => visible.has(group[0]!.toLowerCase()));
  const indexed = new Set(groups.map((group) => group[0]!.toLowerCase()));
  for (const word of words) if (!indexed.has(word.toLowerCase())) groups.push([word]);
  return { groups };
}

export async function highlightVocabulary(sender: Sender): Promise<{ words: string[] }> {
  if (!isWebPage(sender.tab?.url)) throw new Error('Unsupported page');
  const { session, wordCache } = await readLocal<{
    session?: Session;
    wordCache?: WordCache;
  }>([STORAGE_KEYS.session, STORAGE_KEYS.wordCache]);
  const pending = await pendingWords(session?.userId || null);
  if (!session) return { words: await visibleTerms([], pending, null) };
  if (
    wordCache?.userId === session.userId &&
    Array.isArray(wordCache.terms) &&
    Date.now() - (wordCache.termsCachedAt || 0) < 300000
  ) {
    return { words: await visibleTerms(wordCache.terms, pending, session.userId) };
  }
  try {
    const terms = await remoteTerms(session.userId);
    const { wordCache: latestCache } = await readLocal<{ wordCache?: WordCache }>(STORAGE_KEYS.wordCache);
    const currentCache = latestCache?.userId === session.userId ? latestCache : null;
    await writeLocal({
      [STORAGE_KEYS.wordCache]: {
        userId: session.userId,
        words: currentCache?.words || [],
        cachedAt: currentCache?.cachedAt || 0,
        terms,
        termsCachedAt: Date.now(),
      },
    });
    return { words: await visibleTerms(terms, await pendingWords(session.userId), session.userId) };
  } catch {
    const { session: currentSession, wordCache: currentCache } = await readLocal<{
      session?: Session;
      wordCache?: WordCache;
    }>([STORAGE_KEYS.session, STORAGE_KEYS.wordCache]);
    if (currentSession?.userId !== session.userId) return { words: [] };
    const cached =
      currentSession?.userId === session.userId &&
      currentCache?.userId === session.userId &&
      Array.isArray(currentCache.terms) &&
      Date.now() - (currentCache.termsCachedAt || 0) < 86400000
        ? currentCache.terms
        : [];
    return { words: await visibleTerms(cached, await pendingWords(session.userId), session.userId) };
  }
}

async function updateWordCache(
  action: 'save' | 'remove',
  word: string,
  patch: Partial<SavedWord> = {},
  expectedOwner?: string,
): Promise<void> {
  const { session, wordCache } = await readLocal<{ session?: Session; wordCache?: WordCache }>([
    STORAGE_KEYS.session,
    STORAGE_KEYS.wordCache,
  ]);
  if (!session || (expectedOwner && session.userId !== expectedOwner)) return;
  if (action === 'remove') clearCaptionVocabulary();
  const words = wordCache?.userId === session.userId && Array.isArray(wordCache.words) ? wordCache.words : [];
  const key = word.toLocaleLowerCase();
  const matches = (item: SavedWord) =>
    patch.id
      ? item.id === patch.id && (action !== 'remove' || !patch.revision || item.revision === patch.revision)
      : action === 'save'
        ? wordIdentity(item) === wordIdentity({ ...patch, word })
        : item.word?.toLocaleLowerCase() === key &&
          (!patch.targetLanguage || item.targetLanguage === patch.targetLanguage);
  const next =
    action === 'remove'
      ? words.filter((item) => !matches(item))
      : [
          {
            ...(words.find(matches) || {
              word,
              context: '',
              url: '',
              savedAt: Date.now(),
              deck: 'My words',
            }),
            ...patch,
          },
          ...words.filter((item) => !matches(item)),
        ];
  const terms =
    wordCache?.userId === session.userId && Array.isArray(wordCache.terms)
      ? uniqueTerms([
          wordCache.terms.filter((item) => item.toLocaleLowerCase() !== key),
          ...(action === 'save' || next.some((item) => item.word.toLocaleLowerCase() === key) ? [[word]] : []),
        ])
      : undefined;
  await writeLocal({
    [STORAGE_KEYS.wordCache]: {
      userId: session.userId,
      words: next,
      cachedAt: Date.now(),
      terms,
      termsCachedAt: terms ? wordCache?.termsCachedAt : undefined,
    },
  });
}

export async function broadcastHighlights(): Promise<void> {
  if (!chrome.tabs?.query) return;
  const { session, wordCache } = await readLocal<{ session?: Session; wordCache?: WordCache }>([
    STORAGE_KEYS.session,
    STORAGE_KEYS.wordCache,
  ]);
  const cached =
    session && wordCache?.userId === session.userId
      ? Array.isArray(wordCache.terms)
        ? wordCache.terms
        : (wordCache.words || []).map((item) => item.word)
      : [];
  const owner = session?.userId || null;
  const words = await visibleTerms(cached, await pendingWords(owner), owner);
  if (((await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId || null) !== owner) return;
  broadcastTabMessage({ url: ['http://*/*', 'https://*/*'] }, { type: 'refresh-highlights', words });
}

export async function recordWordLookup(message: Message, sender: Sender): Promise<{ count: number }> {
  if (!isWebPage(sender.tab?.url)) throw new Error('Unsupported page');
  const word = normalizeWord(message.word);
  if (!SINGLE_WORD.test(word) || word.length > 100) throw new Error('Invalid word');
  const { wordLookupCounts = {} } = await readLocal<{ wordLookupCounts?: Record<string, number> }>({
    [STORAGE_KEYS.wordLookupCounts]: {},
  });
  const key = word.toLocaleLowerCase();
  const counts = { ...wordLookupCounts, [key]: (wordLookupCounts[key] || 0) + 1 };
  while (Object.keys(counts).length > 500) {
    const oldest = Object.keys(counts)[0];
    if (oldest === undefined) break;
    delete counts[oldest];
  }
  await writeLocal({ [STORAGE_KEYS.wordLookupCounts]: counts });
  try {
    await syncPreferences({ lookupCounts: counts });
  } catch {
    // Keep local lookup counts when preference sync is unavailable.
  }
  return { count: counts[key] ?? 0 };
}

export async function getWordLookupCount(message: Message, sender: Sender): Promise<{ count: number }> {
  if (!isWebPage(sender.tab?.url)) throw new Error('Unsupported page');
  const word = normalizeWord(message.word);
  if (!SINGLE_WORD.test(word) || word.length > 100) throw new Error('Invalid word');
  const { wordLookupCounts = {} } = await readLocal<{ wordLookupCounts?: Record<string, number> }>({
    [STORAGE_KEYS.wordLookupCounts]: {},
  });
  return { count: wordLookupCounts[word.toLocaleLowerCase()] || 0 };
}

export async function handleVocabulary(message: Message, sender: Sender, expectedOwner?: string): Promise<DataRecord> {
  const popup = isExtensionPanel(sender.url);
  if (message.type === 'save-word') {
    if (!popup && !isWebPage(sender.tab?.url)) throw new Error('Unsupported page');
    const item = isRecord(message.item) ? message.item : null;
    if (
      !item ||
      typeof item.word !== 'string' ||
      !item.word.trim() ||
      item.word.length > 100 ||
      typeof item.context !== 'string' ||
      item.context.length > 2000 ||
      (item.translation !== undefined && (typeof item.translation !== 'string' || item.translation.length > 500)) ||
      (item.phonetic !== undefined && (typeof item.phonetic !== 'string' || item.phonetic.length > 120))
    ) {
      throw new Error('Invalid word');
    }
    const deck = typeof item.deck === 'string' ? item.deck.trim().normalize('NFC') : 'My words';
    if (!deck || deck.length > 60) throw new Error('Invalid deck');
    const word: SavedWord = {
      word: item.word.trim().normalize('NFC'),
      ...(typeof item.lemma === 'string' && item.lemma.trim() ? { lemma: item.lemma.trim().normalize('NFC') } : {}),
      ...(typeof item.partOfSpeech === 'string' && item.partOfSpeech.trim()
        ? { partOfSpeech: item.partOfSpeech.trim().normalize('NFC') }
        : {}),
      context: item.context.trim(),
      ...(typeof item.translation === 'string' && item.translation.length <= 500
        ? { translation: item.translation.trim() }
        : {}),
      ...(typeof item.phonetic === 'string' && item.phonetic.length <= 120 ? { phonetic: item.phonetic.trim() } : {}),
      url:
        sender.tab?.url && isWebPage(sender.tab.url)
          ? sender.tab.url
          : typeof item.url === 'string'
            ? item.url
            : API_BASE_URL,
      savedAt: Date.now(),
      deck,
      ...(typeof item.sourceLanguage === 'string' ? { sourceLanguage: item.sourceLanguage } : {}),
      ...(typeof item.targetLanguage === 'string' ? { targetLanguage: item.targetLanguage } : {}),
    };
    const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
    if (message.expectedOwnerId !== undefined && message.expectedOwnerId !== (session?.userId || null))
      throw new Error('Account changed');
    await queueWord(word, session?.userId, true);
    if (session) {
      try {
        await syncPending();
      } catch {
        /* The queued item remains available for retry. */
      }
      const state = await readLocal<{
        session?: Session;
        savedWords?: SavedWord[];
        rejectedSyncItems?: Array<{ ownerId?: string; item?: DataRecord }>;
      }>([STORAGE_KEYS.session, STORAGE_KEYS.savedWords, STORAGE_KEYS.rejectedSyncItems]);
      if (state.session?.userId !== session.userId) throw new Error('Account changed');
      const rejected = state.rejectedSyncItems?.find(
        (entry) => entry.ownerId === session.userId && entry.item?.queueMutationId === word.queueMutationId,
      );
      if (rejected?.item?.deletionId)
        throw new Error('Word was deleted. Open Inspect & Resolve in the Side Panel to save it again.');
      if (rejected) {
        throw new Error('This word could not be saved. Inspect sync errors to repair it.');
      }
      if (!(state.savedWords || []).some((entry) => entry.queueMutationId === word.queueMutationId)) {
        await updateWordCache('save', word.word, word, session.userId);
        await broadcastHighlights();
        return { saved: true };
      }
    }
    await broadcastHighlights();
    return { saved: true, pending: true };
  }

  if (message.type === 'review-word') {
    if (!popup && !isWebPage(sender.tab?.url)) throw new Error('Unsupported page');
    const word = normalizeWord(message.word);
    const grade =
      typeof message.grade === 'string' && ['again', 'hard', 'good', 'easy'].includes(message.grade)
        ? (message.grade as 'again' | 'hard' | 'good' | 'easy')
        : 'good';
    if (!word || word.length > 100) throw new Error('Invalid word');
    const id = typeof message.id === 'string' && WORD_ID.test(message.id) ? message.id : undefined;
    const initialOwner = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId || null;
    if (Object.hasOwn(message, 'expectedOwnerId') && message.expectedOwnerId !== initialOwner)
      throw new Error('Account changed');
    const { nextRecord, activeKey } = await withSessionMutation(() =>
      withSyncQueueMutation(async () => {
        const {
          wordSrsMap = {},
          session,
          wordCache,
          pendingReviews = [],
        } = await readLocal<{
          wordSrsMap?: Record<string, SrsRecord>;
          session?: Session;
          wordCache?: WordCache;
          pendingReviews?: PendingReview[];
        }>([STORAGE_KEYS.wordSrsMap, STORAGE_KEYS.session, STORAGE_KEYS.wordCache, STORAGE_KEYS.pendingReviews]);
        if ((session?.userId || null) !== initialOwner) throw new Error('Account changed');
        let key: string;
        if (initialOwner && id) key = `${initialOwner}:${id}`;
        else {
          const candidates = (await pendingWords(initialOwner)).filter(
            (item) => item.word.normalize('NFC').toLocaleLowerCase() === word.toLocaleLowerCase(),
          );
          const selected =
            message.wordIdentity === undefined
              ? candidates
              : candidates.filter((item) => wordIdentity(item) === message.wordIdentity);
          if (selected.length > 1 || (message.wordIdentity !== undefined && !selected.length))
            throw new Error('Choose a specific saved word before reviewing it.');
          key = localReviewKey(initialOwner, wordIdentity(selected[0] ?? { word }));
          const legacy = legacyReviewKey(initialOwner, word);
          if (candidates.length === 1 && wordSrsMap[legacy]) {
            wordSrsMap[key] ??= wordSrsMap[legacy];
            delete wordSrsMap[legacy];
          }
        }
        const cached =
          session && id && wordCache?.userId === session.userId
            ? wordCache.words.find((item) => item.id === id)?.srs
            : undefined;
        const local = wordSrsMap[key];
        const prior =
          local && (local.lastReviewedAt || 0) >= (cached?.lastReviewedAt || 0)
            ? local
            : (cached as SrsRecord | undefined);
        const nextRecord = computeSm2Review(prior, grade);
        const updates: Record<string, unknown> = { [STORAGE_KEYS.wordSrsMap]: { ...wordSrsMap, [key]: nextRecord } };
        let activeKey: string | undefined;
        if (session && id) {
          const review: PendingReview = {
            wordId: id,
            word,
            grade,
            clientMutationId: crypto.randomUUID(),
            reviewedAt: nextRecord.lastReviewedAt,
            ownerId: session.userId,
          };
          updates[STORAGE_KEYS.pendingReviews] = [...pendingReviews, review];
          activeKey = `${session.userId}:${review.clientMutationId}`;
        }
        await writeLocal(updates);
        if (activeKey) activeReviews.set(activeKey, undefined);
        return { nextRecord, activeKey };
      }),
    );
    if (!activeKey) return { ok: true, srs: nextRecord };
    try {
      await syncPendingReviews();
    } catch {
      // The queue retains unconfirmed mutations. Other mutations may have succeeded.
    }
    const confirmed = activeReviews.get(activeKey);
    activeReviews.delete(activeKey);
    if (confirmed === null) throw new Error('Word not found');
    return confirmed ? { ok: true, srs: confirmed } : { ok: true, srs: nextRecord, pending: true };
  }

  if (!popup && message.type !== 'delete-word' && !(message.type === 'move-word' && isWebPage(sender.tab?.url)))
    throw new Error('Popup only');

  if (message.type === 'list-words') {
    const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
    if (!session)
      return {
        ownerId: null,
        words: await attachSrsToWords(await hideUndoWords(await pendingWords(null), null), null),
        online: false,
      };
    try {
      try {
        await syncPreferences();
      } catch {
        /* Vocabulary can still load while preferences retry. */
      }
      let syncError = '';
      try {
        await syncPending();
      } catch (error) {
        syncError = error instanceof Error ? error.message : 'Sync unavailable';
      }
      const words = await fetchAllWordsFromApi(session.userId);
      let decks: string[] | undefined;
      try {
        const result = await apiRequest('/api/decks', {}, true, undefined, session.userId);
        if (Array.isArray(result.decks))
          decks = result.decks
            .filter(isRecord)
            .map((deck) => deck.name)
            .filter((name): name is string => typeof name === 'string');
      } catch {
        /* Cached local decks remain available offline. */
      }
      if ((await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId !== session.userId) {
        throw new Error('Account changed');
      }
      const { wordCache: previousCache } = await readLocal<{ wordCache?: WordCache }>(STORAGE_KEYS.wordCache);
      const previous = previousCache?.userId === session.userId ? previousCache : null;
      // A full library refresh may have added or removed words on another
      // device. Invalidate derived forms when their source is no longer here.
      const byId = new Map(words.map((item) => [item.id, item]));
      const removed = previous?.words?.some((item) => {
        const current = byId.get(item.id);
        return !current || current.word !== item.word || wordIdentity(current) !== wordIdentity(item);
      });
      if (removed) clearCaptionVocabulary();
      const terms =
        previous?.terms && !removed ? uniqueTerms([previous.terms, words.map((item) => item.word)]) : undefined;
      await writeLocal({
        [STORAGE_KEYS.wordCache]: {
          userId: session.userId,
          words,
          cachedAt: Date.now(),
          terms,
          termsCachedAt: terms && previous?.terms?.length === terms.length ? previous.termsCachedAt : undefined,
        },
      });
      await broadcastHighlights();
      const { rejectedSyncItems = [] } = await readLocal<{ rejectedSyncItems?: Array<{ ownerId?: string }> }>({
        [STORAGE_KEYS.rejectedSyncItems]: [],
      });
      return {
        ownerId: session.userId,
        words: await attachSrsToWords(
          await hideUndoWords(await overlayPendingWords(words, session.userId), session.userId),
          session.userId,
        ),
        online: true,
        rejectedCount: rejectedSyncItems.filter((item) => item.ownerId === session.userId).length,
        ...(syncError ? { error: syncError } : {}),
        ...(decks ? { decks } : {}),
      };
    } catch (error) {
      const { wordCache } = await readLocal<{ wordCache?: WordCache }>(STORAGE_KEYS.wordCache);
      const cached =
        wordCache?.userId === session.userId && Date.now() - wordCache.cachedAt < 86400000 ? wordCache.words : [];
      const { session: currentSession } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
      const { rejectedSyncItems = [] } = await readLocal<{ rejectedSyncItems?: Array<{ ownerId?: string }> }>({
        [STORAGE_KEYS.rejectedSyncItems]: [],
      });
      const merged = currentSession?.userId === session.userId ? await overlayPendingWords(cached, session.userId) : [];
      return {
        ownerId: currentSession?.userId === session.userId ? session.userId : null,
        words: await attachSrsToWords(await hideUndoWords(merged, session.userId), session.userId),
        online: false,
        authExpired: !currentSession,
        rejectedCount:
          currentSession?.userId === session.userId
            ? rejectedSyncItems.filter((item) => item.ownerId === session.userId).length
            : 0,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
  if (message.type === 'create-deck') {
    const name = normalizeWord(message.deck);
    if (!name || name.length > 60) throw new Error('Invalid deck');
    const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
    if (
      Object.prototype.hasOwnProperty.call(message, 'expectedOwnerId') &&
      message.expectedOwnerId !== (session?.userId || null)
    )
      throw new Error('Account changed');
    if (!session) return { ok: true, pending: true };
    try {
      await apiRequest(
        '/api/decks',
        { method: 'POST', body: JSON.stringify({ name }) },
        true,
        undefined,
        session.userId,
      );
      return { ok: true };
    } catch (error) {
      if (error instanceof Error && error.message === 'Account changed') throw error;
      if (isRecord(error) && error.status === 409) return { ok: true };
      if (!isRecord(error) || typeof error.status !== 'number' || error.status === 429 || error.status >= 500)
        return { ok: true, pending: true };
      throw error;
    }
  }
  if (message.type === 'update-word') {
    const word = normalizeWord(message.word);
    const context = typeof message.context === 'string' ? message.context.trim() : null;
    const translation = typeof message.translation === 'string' ? message.translation.trim() : null;
    if (!word || context === null || translation === null || context.length > 2000 || translation.length > 500)
      throw new Error('Invalid word update');
    const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
    if (
      Object.prototype.hasOwnProperty.call(message, 'expectedOwnerId') &&
      message.expectedOwnerId !== (session?.userId || null)
    )
      throw new Error('Account changed');
    const id = typeof message.id === 'string' && WORD_ID.test(message.id) ? message.id : undefined;
    if (message.id && !id) throw new Error('Invalid word ID');
    if (!id || !session) {
      await withSavedWordsMutation(async () => {
        const { savedWords = [], session: currentSession } = await readLocal<{
          savedWords?: SavedWord[];
          session?: Session;
        }>([STORAGE_KEYS.savedWords, STORAGE_KEYS.session]);
        if ((currentSession?.userId || null) !== (session?.userId || null)) throw new Error('Account changed');
        const identity =
          typeof message.sourceLanguage === 'string' && typeof message.partOfSpeech === 'string'
            ? vocabularyIdentity({
                word,
                sourceLanguage: message.sourceLanguage,
                targetLanguage: typeof message.targetLanguage === 'string' ? message.targetLanguage : undefined,
                lemma: typeof message.lemma === 'string' ? message.lemma : undefined,
                partOfSpeech: message.partOfSpeech,
              })
            : undefined;
        const candidates = savedWords.filter(
          (item) =>
            (item.ownerId || null) === (session?.userId || null) &&
            item.word.normalize('NFC').toLocaleLowerCase() === word.toLocaleLowerCase() &&
            (!identity || vocabularyIdentity(item) === identity) &&
            (typeof message.queueMutationId !== 'string' || item.queueMutationId === message.queueMutationId),
        );
        if (candidates.length !== 1) throw new Error('Choose a specific saved word before editing it.');
        await writeLocal({
          [STORAGE_KEYS.savedWords]: savedWords.map((item) =>
            item === candidates[0]
              ? { ...item, context, translation, savedAt: Date.now(), queueMutationId: crypto.randomUUID() }
              : item,
          ),
        });
      });
      return { ok: true, pending: true };
    }
    const edit: PendingWordEdit = {
      mutationId: crypto.randomUUID(),
      id,
      word,
      context,
      translation,
      ownerId: session.userId,
      editedAt: Date.now(),
    };
    await withSyncQueueMutation(async () => {
      const { session: currentSession, pendingWordEdits = [] } = await readLocal<{
        session?: Session;
        pendingWordEdits?: PendingWordEdit[];
      }>([STORAGE_KEYS.session, STORAGE_KEYS.pendingWordEdits]);
      if (currentSession?.userId !== session.userId) throw new Error('Account changed');
      await writeLocal({ [STORAGE_KEYS.pendingWordEdits]: [...pendingWordEdits, edit] });
    });
    try {
      await syncPending();
    } catch {
      // Read the outcome of this edit even if an unrelated action failed.
    }
    const state = await readLocal<{
      session?: Session;
      pendingWordEdits?: PendingWordEdit[];
      rejectedSyncItems?: Array<{ ownerId: string; item: DataRecord; error: string }>;
    }>([STORAGE_KEYS.session, STORAGE_KEYS.pendingWordEdits, STORAGE_KEYS.rejectedSyncItems]);
    if (state.session?.userId !== session.userId) throw new Error('Account changed');
    const rejected = state.rejectedSyncItems?.find(
      (entry) => entry.ownerId === session.userId && entry.item?.mutationId === edit.mutationId,
    );
    if (rejected) throw new Error(rejected.error);
    if (state.pendingWordEdits?.some((entry) => entry.mutationId === edit.mutationId))
      return { ok: true, pending: true };
    return { ok: true };
  }
  if (message.type === 'move-word') {
    const word = typeof message.word === 'string' ? message.word.trim().normalize('NFC') : '';
    const deck = typeof message.deck === 'string' ? message.deck.trim().normalize('NFC') : '';
    if (!word || word.length > 100 || !deck || deck.length > 60) throw new Error('Invalid word or deck');
    const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
    if (
      Object.prototype.hasOwnProperty.call(message, 'expectedOwnerId') &&
      message.expectedOwnerId !== (session?.userId || null)
    )
      throw new Error('Account changed');
    if (message.id && session) {
      if (typeof message.id !== 'string' || !WORD_ID.test(message.id)) throw new Error('Invalid word ID');
      // Replace a prior queued move before retrying. Otherwise an older
      // destination could overwrite a newer choice on the next refresh.
      const { savedWords } = await readLocal<{ savedWords?: SavedWord[] }>(STORAGE_KEYS.savedWords);
      const pendingMove = savedWords?.find((item) => item.ownerId === session.userId && item.id === message.id);
      if (pendingMove) {
        const mutationId = await queueWord({ ...pendingMove, deck, savedAt: Date.now() }, session.userId, false, true);
        await updateWordCache('save', word, { id: message.id, deck }, session.userId);
        try {
          await syncPending();
        } catch {
          // A transient failure keeps the replacement in the queue.
        }
        const state = await readLocal<{
          session?: Session;
          rejectedSyncItems?: Array<{ ownerId: string; item: DataRecord; error: string }>;
        }>([STORAGE_KEYS.session, STORAGE_KEYS.rejectedSyncItems]);
        if (state.session?.userId !== session.userId) throw new Error('Account changed');
        const rejected = state.rejectedSyncItems?.find(
          (entry) => entry.ownerId === session.userId && entry.item?.queueMutationId === mutationId,
        );
        if (rejected) throw new Error(rejected.error);
        return { ok: true };
      }
      let response: DataRecord | undefined;
      try {
        response = await apiRequest(
          `/api/words/${message.id}`,
          { method: 'PATCH', body: JSON.stringify({ deck }) },
          true,
          undefined,
          session.userId,
        );
      } catch (error) {
        const status = isRecord(error) && typeof error.status === 'number' ? error.status : undefined;
        if (
          (status && status >= 400 && status < 500 && status !== 408 && status !== 429) ||
          (error instanceof Error && error.message === 'Account changed')
        )
          throw error;
        const { wordCache } = await readLocal<{ wordCache?: WordCache }>(STORAGE_KEYS.wordCache);
        const cached =
          wordCache?.userId === session.userId ? wordCache.words.find((item) => item.id === message.id) : undefined;
        if (!cached) throw new Error('Word unavailable for offline move');
        await queueWord({ ...cached, deck, savedAt: Date.now() }, session.userId, false, true);
        await updateWordCache('save', word, { id: message.id as string, deck }, session.userId);
      }
      if (response) {
        if (
          !isRecord(response.word) ||
          response.word.id !== message.id ||
          typeof response.word.revision !== 'string' ||
          !WORD_ID.test(response.word.revision)
        ) {
          await updateWordCache('save', word, { id: message.id as string, revision: undefined }, session.userId);
          throw new Error('Word updated but could not be verified. Refresh before deleting.');
        }
        await updateWordCache('save', word, response.word as unknown as SavedWord, session.userId);
      }
    } else {
      await withSavedWordsMutation(async () => {
        const { savedWords = [], session: currentSession } = await readLocal<{
          savedWords?: SavedWord[];
          session?: Session;
        }>([STORAGE_KEYS.savedWords, STORAGE_KEYS.session]);
        if ((currentSession?.userId || null) !== (session?.userId || null)) throw new Error('Account changed');
        const identity =
          typeof message.sourceLanguage === 'string' && typeof message.partOfSpeech === 'string'
            ? vocabularyIdentity({
                word,
                sourceLanguage: message.sourceLanguage,
                targetLanguage: typeof message.targetLanguage === 'string' ? message.targetLanguage : undefined,
                lemma: typeof message.lemma === 'string' ? message.lemma : undefined,
                partOfSpeech: message.partOfSpeech,
              })
            : undefined;
        const candidates = savedWords.filter(
          (item) =>
            (item.ownerId || null) === (session?.userId || null) &&
            item.word?.normalize('NFC').toLocaleLowerCase() === word.toLocaleLowerCase() &&
            (!identity || vocabularyIdentity(item) === identity) &&
            (typeof message.queueMutationId !== 'string' || item.queueMutationId === message.queueMutationId),
        );
        if (candidates.length !== 1) throw new Error('Choose a specific saved word before moving it.');
        await writeLocal({
          [STORAGE_KEYS.savedWords]: savedWords.map((item) =>
            item === candidates[0] ? { ...item, deck, queueMutationId: crypto.randomUUID() } : item,
          ),
        });
      });
    }
    return { ok: true };
  }
  if (message.type === 'rename-deck' || message.type === 'delete-deck') {
    const name = normalizeWord(message.deck);
    if (!name || name.length > 60 || name.toLocaleLowerCase() === 'my words') throw new Error('Invalid deck');
    const rename = message.type === 'rename-deck';
    const newName = normalizeWord(message.newName);
    if (rename && (!newName || newName.length > 60)) throw new Error('Invalid deck name');
    const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
    if (!session) throw new Error('Sign in to manage decks');
    await withPreferencesSyncMutation(() =>
      withSavedWordsMutation(async () => {
        const state = await readLocal<{
          session?: Session;
          savedWords?: SavedWord[];
          wordCache?: WordCache;
          saveDeckCache?: { ownerId: string | null; decks: string[]; updatedAt: number };
          preferencesCache?: { userId: string; settings: DataRecord };
          pendingPreferencesByOwner?: Record<string, DataRecord>;
          pendingWordSaveClaims?: WordSaveClaim[];
        }>([
          STORAGE_KEYS.session,
          STORAGE_KEYS.savedWords,
          STORAGE_KEYS.wordCache,
          STORAGE_KEYS.saveDeckCache,
          STORAGE_KEYS.preferencesCache,
          'pendingPreferencesByOwner',
          'pendingWordSaveClaims',
        ]);
        if (state.session?.userId !== session.userId) throw new Error('Account changed');
        const matches = (deck: unknown) =>
          typeof deck === 'string' && deck.normalize('NFC').toLocaleLowerCase() === name.toLocaleLowerCase();
        if (
          (state.savedWords || []).some(
            (item) =>
              item.ownerId === session.userId &&
              matches(item.deck) &&
              (isWordSaveInFlight(session.userId, wordIdentity(item)) ||
                (state.pendingWordSaveClaims || []).some(
                  (claim) => claim.ownerId === session.userId && claim.identity === wordIdentity(item),
                )),
          )
        ) {
          throw new Error('Wait for pending word sync before managing this deck.');
        }
        invalidateSaveDeckFetch();
        await apiRequest(
          '/api/decks',
          { method: rename ? 'PATCH' : 'DELETE', body: JSON.stringify(rename ? { oldName: name, newName } : { name }) },
          true,
          undefined,
          session.userId,
        );
        if ((await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId !== session.userId)
          throw new Error('Account changed');
        invalidateSaveDeckFetch();
        const target = rename ? newName : 'My words';
        const replaceDecks = (decks: unknown) =>
          libraryDecks(
            (Array.isArray(decks) ? decks : [])
              .filter((deck): deck is string => typeof deck === 'string')
              .flatMap((deck) => (matches(deck) ? (rename ? [newName] : []) : [deck])),
            [],
          );
        const updates: DataRecord = {
          [STORAGE_KEYS.savedWords]: (state.savedWords || []).map((item) =>
            item.ownerId === session.userId && matches(item.deck)
              ? { ...item, deck: target, queueMutationId: crypto.randomUUID() }
              : item,
          ),
        };
        if (state.wordCache?.userId === session.userId)
          updates[STORAGE_KEYS.wordCache] = {
            ...state.wordCache,
            words: state.wordCache.words.map((item) => (matches(item.deck) ? { ...item, deck: target } : item)),
            cachedAt: Date.now(),
          };
        if (state.saveDeckCache?.ownerId === session.userId)
          updates[STORAGE_KEYS.saveDeckCache] = {
            ...state.saveDeckCache,
            decks: replaceDecks(state.saveDeckCache.decks),
            updatedAt: Date.now(),
          };
        if (state.preferencesCache?.userId === session.userId)
          updates[STORAGE_KEYS.preferencesCache] = {
            ...state.preferencesCache,
            settings: {
              ...state.preferencesCache.settings,
              vocabularyDecks: replaceDecks(state.preferencesCache.settings.vocabularyDecks),
              ...(matches(state.preferencesCache.settings.activeDeck) ? { activeDeck: target } : {}),
            },
          };
        const pending = state.pendingPreferencesByOwner?.[session.userId];
        if (pending)
          updates.pendingPreferencesByOwner = {
            ...state.pendingPreferencesByOwner,
            [session.userId]: {
              ...pending,
              ...(Array.isArray(pending.vocabularyDecks)
                ? { vocabularyDecks: replaceDecks(pending.vocabularyDecks) }
                : {}),
              ...(matches(pending.activeDeck) ? { activeDeck: target } : {}),
            },
          };
        await writeLocal(updates);
      }),
    );
    return { ok: true };
  }
  if (message.type === 'delete-word') {
    const id = typeof message.id === 'string' && WORD_ID.test(message.id) ? message.id : undefined;
    if (message.id && !id) throw new Error('Invalid word ID');
    const word = normalizeWord(message.word);
    // A local save may be a phrase. Its lexical identity and queued mutation
    // distinguish the exact entry even before the server assigns an ID.
    if (!word || word.length > 100) throw new Error('Invalid word');
    const revision =
      typeof message.revision === 'string' && WORD_ID.test(message.revision) ? message.revision : undefined;
    const identity = typeof message.wordIdentity === 'string' ? message.wordIdentity : undefined;
    const savedAt =
      typeof message.savedAt === 'number' && Number.isFinite(message.savedAt) ? message.savedAt : undefined;
    const queueMutationId = typeof message.queueMutationId === 'string' ? message.queueMutationId : undefined;
    const queuedSavedAt =
      typeof message.queuedSavedAt === 'number' && Number.isFinite(message.queuedSavedAt)
        ? message.queuedSavedAt
        : undefined;
    const operationId = typeof message.operationId === 'string' ? message.operationId : undefined;
    if (id && !revision) throw new Error('Reconnect and refresh this word before deleting it.');
    if (!id && !identity) throw new Error('Choose a specific saved word before deleting it.');
    const key = word.toLocaleLowerCase();
    const deletedAt = Date.now();
    const session = await withSavedWordsMutation(async () => {
      const {
        session,
        savedWords = [],
        pendingDeletions = [],
      } = await readLocal<{
        session?: Session;
        savedWords?: SavedWord[];
        pendingDeletions?: PendingDeletion[];
      }>([STORAGE_KEYS.session, STORAGE_KEYS.savedWords, STORAGE_KEYS.pendingDeletions]);
      if (expectedOwner && session?.userId !== expectedOwner) throw new Error('Account changed');
      const queued = savedWords.filter(
        (item) =>
          (item.ownerId || null) !== (session?.userId || null) ||
          !identity ||
          wordIdentity(item) !== identity ||
          (queueMutationId
            ? item.queueMutationId !== queueMutationId
            : queuedSavedAt === undefined || !!item.queueMutationId || item.savedAt !== queuedSavedAt),
      );
      const deletion: PendingDeletion = {
        id,
        word,
        ownerId: session?.userId || null,
        deletedAt,
        ...(operationId ? { operationId } : {}),
        ...(typeof message.targetLanguage === 'string' ? { targetLanguage: message.targetLanguage } : {}),
        ...(identity ? { wordIdentity: identity } : {}),
        ...(savedAt !== undefined ? { savedAt } : {}),
        ...(revision ? { revision } : {}),
      };
      await writeLocal({
        [STORAGE_KEYS.savedWords]: queued,
        [STORAGE_KEYS.pendingDeletions]: session && id && revision ? [...pendingDeletions, deletion] : pendingDeletions,
      });
      return session;
    });
    if (session) {
      try {
        await syncPending();
      } catch {
        /* Tombstone remains for the next connection. */
      }
    }
    await broadcastHighlights();
    return {
      ok: true,
      pending: Boolean(
        session &&
        (
          await readLocal<{ pendingDeletions?: PendingDeletion[] }>(STORAGE_KEYS.pendingDeletions)
        ).pendingDeletions?.some((item) => item.deletedAt === deletedAt),
      ),
    };
  }
  throw new Error('Unsupported message');
}

function normalizeWord(value: unknown): string {
  return typeof value === 'string' ? value.trim().normalize('NFC') : '';
}
