import { apiRequest } from '../auth/session';
import {
  MAX_PENDING_SENTENCES,
  SENTENCE_QUEUE_FULL,
  STORAGE_KEYS,
  readLocal,
  withSyncQueueMutation,
  writeLocal,
} from '../../platform/storage';
import { quarantineRejected } from './rejected-sync';
import {
  isRecord,
  isSupportedLanguageCode,
  type DataRecord,
  type PendingSentence,
  type RejectedSyncItem,
  type Session,
} from '@vocamori/shared';

const YOUTUBE_WATCH = /^https:\/\/www\.youtube\.com\/watch(?:\?|$)/;

interface SentenceQueue extends Record<string, unknown> {
  session?: Session;
  pendingSentences?: PendingSentence[];
  rejectedSyncItems?: RejectedSyncItem[];
}

function sentencePayload(message: DataRecord, sourceUrl: string, timestampMs: number | null) {
  const sourceText = typeof message.sourceText === 'string' ? message.sourceText.trim().normalize('NFC') : '';
  const translatedText =
    typeof message.translatedText === 'string' ? message.translatedText.trim().normalize('NFC') : '';
  const sourceLanguage =
    typeof message.sourceLanguage === 'string' ? message.sourceLanguage.trim().toLowerCase() : message.sourceLanguage;
  const targetLanguage =
    typeof message.targetLanguage === 'string' ? message.targetLanguage.trim().toLowerCase() : message.targetLanguage;
  if (
    !sourceText ||
    sourceText.length > 2000 ||
    !translatedText ||
    translatedText.length > 2000 ||
    typeof sourceLanguage !== 'string' ||
    typeof targetLanguage !== 'string' ||
    !isSupportedLanguageCode(sourceLanguage) ||
    !isSupportedLanguageCode(targetLanguage)
  ) {
    throw new Error('Invalid sentence');
  }
  return {
    sourceText,
    translatedText,
    sourceLanguage,
    targetLanguage,
    sourceUrl,
    timestampMs,
    clientMutationId: crypto.randomUUID(),
  };
}

async function queueSentence(sentence: PendingSentence): Promise<boolean> {
  return withSyncQueueMutation(async () => {
    const { pendingSentences = [] } = await readLocal<SentenceQueue>({
      [STORAGE_KEYS.pendingSentences]: [],
    });
    const entries = Array.isArray(pendingSentences) ? pendingSentences : [];
    if (entries.length >= MAX_PENDING_SENTENCES) return false;
    await writeLocal({ [STORAGE_KEYS.pendingSentences]: [sentence, ...entries] });
    return true;
  });
}

async function removeSyncedSentence(sentence: PendingSentence): Promise<void> {
  await withSyncQueueMutation(async () => {
    const { pendingSentences = [] } = await readLocal<{ pendingSentences?: PendingSentence[] }>({
      [STORAGE_KEYS.pendingSentences]: [],
    });
    const entries = Array.isArray(pendingSentences) ? pendingSentences : [];
    await writeLocal({
      [STORAGE_KEYS.pendingSentences]: entries.filter(
        (item) => item.clientMutationId !== sentence.clientMutationId || item.ownerId !== sentence.ownerId,
      ),
    });
  });
}

export async function syncPendingSentences(expectedOwner?: string): Promise<number> {
  const snapshot = await withSyncQueueMutation(async () => {
    const { session, pendingSentences = [] } = await readLocal<SentenceQueue>([
      STORAGE_KEYS.session,
      STORAGE_KEYS.pendingSentences,
    ]);
    if (!session || (expectedOwner && expectedOwner !== session.userId)) return null;
    const entries = Array.isArray(pendingSentences) ? pendingSentences : [];
    // Assign signed-out saves before upload so an interrupted request stays with this account.
    const claimed = entries.map((item) => (item.ownerId ? item : { ...item, ownerId: session.userId }));
    if (claimed.some((item, index) => item !== entries[index])) {
      await writeLocal({ [STORAGE_KEYS.pendingSentences]: claimed });
    }
    return { ownerId: session.userId, pending: claimed.filter((item) => item.ownerId === session.userId) };
  });
  if (!snapshot) return 0;
  const { ownerId, pending } = snapshot;
  let synced = 0;
  for (const sentence of pending) {
    try {
      await apiRequest(
        '/api/sentences',
        {
          method: 'POST',
          body: JSON.stringify({
            sourceText: sentence.sourceText,
            translatedText: sentence.translatedText,
            sourceLanguage: sentence.sourceLanguage,
            targetLanguage: sentence.targetLanguage,
            sourceUrl: sentence.sourceUrl,
            timestampMs: sentence.timestampMs,
            clientMutationId: sentence.clientMutationId,
          }),
        },
        true,
        undefined,
        ownerId,
      );
    } catch (error) {
      if (!isRecord(error) || error.status !== 400) throw error;
      await quarantineRejected('sentence', ownerId, sentence as unknown as DataRecord, 'Invalid sentence');
      continue;
    }
    await removeSyncedSentence(sentence);
    synced++;
  }
  return synced;
}

async function saveSentence(
  message: DataRecord,
  sender: { tab?: { url?: string } },
  timestampMs: number | null,
): Promise<DataRecord> {
  const payload = sentencePayload(message, pageUrlFromSender(sender), timestampMs);
  const { session } = await readLocal<SentenceQueue>(STORAGE_KEYS.session);
  const sentence: PendingSentence = {
    ...payload,
    savedAt: Date.now(),
    ownerId: session?.userId || null,
  };
  if (!(await queueSentence(sentence))) {
    if (!session) throw new Error(SENTENCE_QUEUE_FULL);
    // A signed-in learner may have reconnected with a full queue.
    await syncPendingSentences(session.userId).catch(() => {});
    if (!(await queueSentence(sentence))) throw new Error(SENTENCE_QUEUE_FULL);
  }
  if (!session) return { saved: true, pending: true };
  await syncPendingSentences(session.userId).catch(() => {});
  const state = await readLocal<SentenceQueue>([
    STORAGE_KEYS.session,
    STORAGE_KEYS.pendingSentences,
    STORAGE_KEYS.rejectedSyncItems,
  ]);
  if (state.session?.userId !== session.userId) throw new Error('Account changed');
  if (
    Array.isArray(state.rejectedSyncItems) &&
    state.rejectedSyncItems.some(
      (entry) =>
        entry?.kind === 'sentence' &&
        entry.ownerId === session.userId &&
        entry.item?.clientMutationId === sentence.clientMutationId,
    )
  ) {
    throw new Error('This sentence could not be saved. Inspect sync errors to repair it.');
  }
  return {
    saved: true,
    pending:
      Array.isArray(state.pendingSentences) &&
      state.pendingSentences.some((item) => item.clientMutationId === sentence.clientMutationId),
  };
}

function pageUrlFromSender(sender: { tab?: { url?: string } }): string {
  const sourceUrl = sender.tab?.url?.trim() || '';
  try {
    const url = new URL(sourceUrl);
    if (!['http:', 'https:'].includes(url.protocol) || sourceUrl.length > 2048) throw new Error();
  } catch {
    throw new Error('Invalid sentence page');
  }
  return sourceUrl;
}

export async function saveSelectionSentence(
  message: DataRecord,
  sender: { tab?: { url?: string } },
): Promise<DataRecord> {
  return saveSentence(message, sender, null);
}

export async function saveCaptionSentence(
  message: DataRecord,
  sender: { tab?: { url?: string } },
): Promise<DataRecord> {
  const sourceUrl = sender.tab?.url || '';
  const timestampMs = message.timestampMs;
  if (
    !YOUTUBE_WATCH.test(sourceUrl) ||
    typeof timestampMs !== 'number' ||
    !Number.isInteger(timestampMs) ||
    timestampMs < 0 ||
    timestampMs > 864000000
  ) {
    throw new Error('Invalid caption sentence');
  }
  return saveSentence(message, sender, timestampMs);
}
