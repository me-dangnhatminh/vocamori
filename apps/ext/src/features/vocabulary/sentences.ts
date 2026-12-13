import { apiRequest } from '../auth/session';
import { STORAGE_KEYS, readLocal, withSyncQueueMutation, writeLocal } from '../../platform/storage';
import { quarantineRejected } from './rejected-sync';
import {
  isRecord,
  isSupportedLanguageCode,
  type DataRecord,
  type PendingSentence,
  type Session,
} from '@lingora/shared';

const YOUTUBE_WATCH = /^https:\/\/www\.youtube\.com\/watch(?:\?|$)/;
const MAX_PENDING_SENTENCES = 500;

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

async function queueSentence(sentence: PendingSentence): Promise<void> {
  await withSyncQueueMutation(async () => {
    const { pendingSentences = [] } = await readLocal<{ pendingSentences?: PendingSentence[] }>({
      [STORAGE_KEYS.pendingSentences]: [],
    });
    const entries = Array.isArray(pendingSentences) ? pendingSentences : [];
    const next = [sentence, ...entries.filter((item) => item.clientMutationId !== sentence.clientMutationId)];
    await writeLocal({ [STORAGE_KEYS.pendingSentences]: next.slice(0, MAX_PENDING_SENTENCES) });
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

async function pendingSentencesForSession(session?: Session): Promise<PendingSentence[]> {
  const { pendingSentences = [] } = await readLocal<{ pendingSentences?: PendingSentence[] }>({
    [STORAGE_KEYS.pendingSentences]: [],
  });
  return Array.isArray(pendingSentences)
    ? pendingSentences.filter((item) => !item.ownerId || item.ownerId === session?.userId)
    : [];
}

export async function syncPendingSentences(): Promise<number> {
  const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
  if (!session) return 0;
  const pending = await pendingSentencesForSession(session);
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
        session.userId,
      );
    } catch (error) {
      if (!isRecord(error) || error.status !== 400) throw error;
      await quarantineRejected('sentence', session.userId, sentence as unknown as DataRecord, 'Invalid sentence');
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
  const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
  const sentence: PendingSentence = {
    ...payload,
    savedAt: Date.now(),
    ownerId: session?.userId || null,
  };
  await queueSentence(sentence);

  if (!session) return { saved: true, pending: true };
  try {
    await syncPendingSentences();
    const remaining = await pendingSentencesForSession(session);
    return {
      saved: true,
      pending: remaining.some((item) => item.clientMutationId === sentence.clientMutationId),
    };
  } catch {
    return { saved: true, pending: true };
  }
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
