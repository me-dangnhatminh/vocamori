import {
  canUndo,
  readingForms,
  undoDeadline,
  UNDO_EXPIRED,
  isRecord,
  vocabularyIdentity,
  type DataRecord,
  type PendingUndoDeletion,
  type SavedWord,
  type Session,
} from '@vocamori/shared';
import { readLocal, STORAGE_KEYS, withSavedWordsMutation, writeLocal } from '../../platform/storage';
import { broadcastHighlights, handleVocabulary, isWordSaveInFlight } from './background';
import { apiRequest } from '../auth/session';

type Sender = { id?: string; frameId?: number; url?: string; tab?: { id?: number; url?: string } };
type DeletionNotice = { id: string; ownerId: string | null; word: string; message: string };
let flushing: Promise<void> | null = null;
let scheduled: { deadline: number; timer: ReturnType<typeof setTimeout> } | undefined;

function scheduleUndoFlush(deadline: number): void {
  if (scheduled && scheduled.deadline <= deadline) return;
  if (scheduled) clearTimeout(scheduled.timer);
  const timer = setTimeout(
    () => {
      scheduled = undefined;
      void flushUndoDeletions().catch(() => {});
    },
    Math.max(0, deadline - Date.now()),
  );
  scheduled = { deadline, timer };
}

function permitted(sender: Sender): boolean {
  if (sender.id !== chrome.runtime.id) return false;
  if ([chrome.runtime.getURL('popup.html'), chrome.runtime.getURL('vocabulary.html')].includes(sender.url || ''))
    return true;
  try {
    const url = new URL(sender.url || '');
    return (
      sender.frameId === 0 &&
      ['http:', 'https:'].includes(url.protocol) &&
      new URL(sender.tab?.url || '').origin === url.origin
    );
  } catch {
    return false;
  }
}

export async function flushUndoDeletions(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    const { session, pendingUndoDeletions = [] } = await readLocal<{
      session?: Session;
      pendingUndoDeletions?: PendingUndoDeletion[];
    }>([STORAGE_KEYS.session, STORAGE_KEYS.pendingUndoDeletions]);
    for (const item of pendingUndoDeletions) {
      if (item.ownerId && item.ownerId !== session?.userId) continue;
      if (canUndo(item, Date.now())) {
        scheduleUndoFlush(item.deadline);
        continue;
      }
      const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
      if (item.ownerId && current?.userId !== item.ownerId) continue;
      // Old operations without a revision cannot safely delete a remote row.
      if ((item.wordId && !item.revision) || (!item.wordId && !item.wordIdentity)) {
        await withSavedWordsMutation(async () => {
          const { pendingUndoDeletions = [], undoDeletionNotices = [] } = await readLocal<{
            pendingUndoDeletions?: PendingUndoDeletion[];
            undoDeletionNotices?: DeletionNotice[];
          }>([STORAGE_KEYS.pendingUndoDeletions, 'undoDeletionNotices']);
          await writeLocal({
            [STORAGE_KEYS.pendingUndoDeletions]: pendingUndoDeletions.filter((entry) => entry.id !== item.id),
            undoDeletionNotices: [
              ...undoDeletionNotices.filter((entry) => entry.id !== item.id),
              {
                id: item.id,
                ownerId: item.ownerId,
                word: item.word,
                message: 'A previous deletion could not be verified and was restored. Refresh and try again.',
              },
            ].slice(-100),
          });
        });
        await broadcastHighlights();
        continue;
      }
      if (!item.ownerId) {
        await withSavedWordsMutation(async () => {
          const { savedWords = [] } = await readLocal<{ savedWords?: SavedWord[] }>(STORAGE_KEYS.savedWords);
          await writeLocal({
            [STORAGE_KEYS.savedWords]: savedWords.filter(
              (word) =>
                word.ownerId ||
                (item.queueMutationId
                  ? word.queueMutationId !== item.queueMutationId
                  : item.queuedSavedAt === undefined ||
                    !!word.queueMutationId ||
                    word.savedAt !== item.queuedSavedAt ||
                    !item.wordIdentity ||
                    vocabularyIdentity(word) !== item.wordIdentity),
            ),
          });
        });
      } else {
        await handleVocabulary(
          {
            type: 'delete-word',
            word: item.word,
            id: item.wordId,
            targetLanguage: item.targetLanguage,
            wordIdentity: item.wordIdentity,
            savedAt: item.savedAt,
            revision: item.revision,
            queueMutationId: item.queueMutationId,
            queuedSavedAt: item.queuedSavedAt,
            operationId: item.id,
          },
          { url: chrome.runtime.getURL('vocabulary.html') },
          item.ownerId,
        );
      }
      await withSavedWordsMutation(async () => {
        const latest = await readLocal<{ pendingUndoDeletions?: PendingUndoDeletion[] }>(
          STORAGE_KEYS.pendingUndoDeletions,
        );
        await writeLocal({
          [STORAGE_KEYS.pendingUndoDeletions]: (latest.pendingUndoDeletions || []).filter(
            (entry) => entry.id !== item.id,
          ),
        });
      });
      await broadcastHighlights();
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

export async function handleUndoDeletion(message: DataRecord, sender: Sender): Promise<DataRecord> {
  if (!permitted(sender)) throw new Error('Unsupported page');
  if (message.type === 'list-word-deletion-candidates') {
    const word = typeof message.word === 'string' ? message.word.trim().normalize('NFC').toLocaleLowerCase() : '';
    const target = typeof message.targetLanguage === 'string' ? message.targetLanguage : undefined;
    if (!word || word.length > 100) throw new Error('Invalid word');
    const source = typeof message.sourceLanguage === 'string' ? message.sourceLanguage : undefined;
    const variants = new Set(source ? readingForms(word, source) : []);
    if (source && typeof message.lemma === 'string' && message.lemma.length <= 100) {
      const lemma = message.lemma.trim().normalize('NFC').toLocaleLowerCase();
      if (lemma) variants.add(lemma);
    }
    const owner = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId || null;
    const result = await handleVocabulary({ type: 'list-words' }, { url: chrome.runtime.getURL('vocabulary.html') });
    let complete = !owner;
    const matchedIds = new Set<string>();
    if (owner) {
      try {
        const params = new URLSearchParams({ view: 'matches', term: word });
        if (target) params.set('targetLanguage', target);
        const response = await apiRequest(`/api/words?${params}`, {}, true, undefined, owner);
        if (!Array.isArray(response.ids) || response.ids.some((id) => typeof id !== 'string'))
          throw new Error('Invalid matches');
        for (const id of response.ids) matchedIds.add(id as string);
        complete = true;
      } catch {
        /* Exact local records remain usable when the form index is unavailable. */
      }
    }
    if (((await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId || null) !== owner)
      throw new Error('Account changed');
    const words = Array.isArray(result.words) ? result.words.filter(isRecord) : [];
    return {
      ownerId: owner,
      complete,
      items: words
        .filter(
          (item) =>
            typeof item.word === 'string' &&
            (!source || (item.sourceLanguage || 'en') === source) &&
            (variants.has(item.word.normalize('NFC').toLowerCase()) ||
              item.word.normalize('NFC').toLocaleLowerCase() === word ||
              (typeof item.id === 'string' && matchedIds.has(item.id))) &&
            (!target || (item.targetLanguage || 'vi') === target),
        )
        .map((item) => ({
          ...(typeof item.id === 'string' ? { id: item.id } : {}),
          word: item.word,
          sourceLanguage: typeof item.sourceLanguage === 'string' ? item.sourceLanguage : 'en',
          targetLanguage: typeof item.targetLanguage === 'string' ? item.targetLanguage : 'vi',
          lemma: typeof item.lemma === 'string' && item.lemma ? item.lemma : item.word,
          partOfSpeech: typeof item.partOfSpeech === 'string' && item.partOfSpeech ? item.partOfSpeech : 'unknown',
          deck: typeof item.deck === 'string' && item.deck.trim() ? item.deck : 'My words',
          ...(typeof item.savedAt === 'number' ? { savedAt: item.savedAt } : {}),
          ...(typeof item.queueMutationId === 'string' ? { queueMutationId: item.queueMutationId } : {}),
          ...(typeof item.revision === 'string' ? { revision: item.revision } : {}),
        })),
    };
  }
  // Chrome supplies the sender. Ignore any surface claimed in the payload.
  const surface =
    sender.url === chrome.runtime.getURL('popup.html')
      ? 'popup'
      : sender.url === chrome.runtime.getURL('vocabulary.html')
        ? 'panel'
        : 'tab:' + sender.tab?.id;
  let created = false;
  const result = await withSavedWordsMutation(async () => {
    const {
      session,
      pendingUndoDeletions = [],
      savedWords = [],
      undoDeletionNotices = [],
      pendingWordSaveClaims = [],
    } = await readLocal<{
      session?: Session;
      pendingUndoDeletions?: PendingUndoDeletion[];
      savedWords?: SavedWord[];
      undoDeletionNotices?: DeletionNotice[];
      pendingWordSaveClaims?: Array<{ ownerId: string; identity: string }>;
    }>([
      STORAGE_KEYS.session,
      STORAGE_KEYS.pendingUndoDeletions,
      STORAGE_KEYS.savedWords,
      'undoDeletionNotices',
      'pendingWordSaveClaims',
    ]);
    const ownerId = session?.userId || null;
    if (message.type === 'list-pending-undo')
      return {
        items: pendingUndoDeletions.filter((item) => item.ownerId === ownerId && (item.surface ?? 'panel') === surface),
        // Long-lived sync failures stay in the library even if the source tab is gone.
        notices: surface === 'panel' ? undoDeletionNotices.filter((item) => item.ownerId === ownerId) : [],
      };
    if (message.type === 'dismiss-undo-notice') {
      if (typeof message.id !== 'string') throw new Error('Invalid notice');
      await writeLocal({
        undoDeletionNotices: undoDeletionNotices.filter((item) => item.ownerId !== ownerId || item.id !== message.id),
      });
      return { ok: true };
    }
    if (message.type === 'cancel-word-deletion') {
      const item = pendingUndoDeletions.find((entry) => entry.id === message.operationId && entry.ownerId === ownerId);
      if (!item || !canUndo(item, Date.now())) throw new Error(UNDO_EXPIRED);
      await writeLocal({
        [STORAGE_KEYS.pendingUndoDeletions]: pendingUndoDeletions.filter((entry) => entry.id !== item.id),
      });
      return { ok: true };
    }
    const word = typeof message.word === 'string' ? message.word.trim().normalize('NFC') : '';
    const wordId = typeof message.id === 'string' ? message.id : undefined;
    const targetLanguage = typeof message.targetLanguage === 'string' ? message.targetLanguage : undefined;
    if (Object.prototype.hasOwnProperty.call(message, 'expectedOwnerId') && message.expectedOwnerId !== ownerId)
      throw new Error('Account changed');
    if (
      message.type !== 'stage-word-deletion' ||
      !word ||
      word.length > 100 ||
      (wordId && !/^[0-9a-f-]{36}$/i.test(wordId))
    )
      throw new Error('Invalid word');
    const revision =
      typeof message.revision === 'string' && /^[0-9a-f-]{36}$/i.test(message.revision) ? message.revision : undefined;
    if (wordId && !revision) throw new Error('Reconnect and refresh this word before deleting it.');
    const identity =
      typeof message.sourceLanguage === 'string' && typeof message.partOfSpeech === 'string'
        ? vocabularyIdentity({
            word,
            sourceLanguage: message.sourceLanguage,
            targetLanguage,
            lemma: typeof message.lemma === 'string' ? message.lemma : undefined,
            partOfSpeech: message.partOfSpeech,
          })
        : undefined;
    if (!wordId && !identity) throw new Error('Choose a specific saved word before deleting it.');
    if (
      identity &&
      (isWordSaveInFlight(ownerId, identity) ||
        pendingWordSaveClaims.some((claim) => claim.ownerId === ownerId && claim.identity === identity))
    )
      throw new Error('This word is syncing. Refresh before deleting it.');
    const existing = pendingUndoDeletions.find(
      (item) =>
        item.ownerId === ownerId &&
        (wordId && item.wordId
          ? item.wordId === wordId
          : identity && item.wordIdentity
            ? identity === item.wordIdentity
            : !wordId &&
              !identity &&
              !item.wordId &&
              !item.wordIdentity &&
              item.word.toLocaleLowerCase() === word.toLocaleLowerCase() &&
              item.targetLanguage === targetLanguage),
    );
    if (existing) return { operation: existing };
    const savedAt =
      typeof message.savedAt === 'number' && Number.isFinite(message.savedAt) && message.savedAt >= 0
        ? message.savedAt
        : undefined;
    const queued = savedWords.find(
      (item) =>
        (item.ownerId || null) === ownerId &&
        identity &&
        vocabularyIdentity(item) === identity &&
        (typeof message.queueMutationId === 'string'
          ? item.queueMutationId === message.queueMutationId
          : savedAt !== undefined && !item.queueMutationId && item.savedAt === savedAt),
    );
    if (!wordId && !queued) throw new Error('Refresh this word before deleting it.');
    const operation: PendingUndoDeletion = {
      id: crypto.randomUUID(),
      ownerId,
      surface,
      word,
      ...(wordId ? { wordId } : {}),
      ...(targetLanguage ? { targetLanguage } : {}),
      ...(identity ? { wordIdentity: identity } : {}),
      ...(savedAt !== undefined ? { savedAt } : {}),
      ...(revision ? { revision } : {}),
      ...(queued?.queueMutationId
        ? { queueMutationId: queued.queueMutationId }
        : queued
          ? { queuedSavedAt: queued.savedAt }
          : {}),
      deadline: undoDeadline(Date.now()),
    };
    await writeLocal({ [STORAGE_KEYS.pendingUndoDeletions]: [...pendingUndoDeletions, operation] });
    created = true;
    return { operation };
  });
  if (isRecord(result.operation)) {
    const { id: operationId, deadline } = result.operation;
    const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
    if ((current?.userId || null) !== (result.operation.ownerId || null)) {
      if (created)
        await withSavedWordsMutation(async () => {
          const { pendingUndoDeletions = [] } = await readLocal<{ pendingUndoDeletions?: PendingUndoDeletion[] }>(
            STORAGE_KEYS.pendingUndoDeletions,
          );
          await writeLocal({
            [STORAGE_KEYS.pendingUndoDeletions]: pendingUndoDeletions.filter((item) => item.id !== operationId),
          });
        });
      throw new Error('Account changed');
    }
    if (typeof deadline === 'number') scheduleUndoFlush(deadline);
  }
  if (message.type !== 'list-pending-undo') await broadcastHighlights();
  return result;
}
