import {
  isRecord,
  isSupportedLanguageCode,
  vocabularyIdentity,
  type WordCache,
  type DataRecord,
  type RejectedSyncItem,
  type Session,
} from '@vocamori/shared';
import {
  MAX_PENDING_SENTENCES,
  SENTENCE_QUEUE_FULL,
  readLocal,
  STORAGE_KEYS,
  withSavedWordsMutation,
  withSyncQueueMutation,
  writeLocal,
} from '../../platform/storage';

type Kind = RejectedSyncItem['kind'];
type Rejected = RejectedSyncItem;

function identified(value: unknown): Rejected[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isRecord)
    .filter(
      (item) =>
        ['word', 'edit', 'sentence'].includes(String(item.kind)) &&
        typeof item.ownerId === 'string' &&
        isRecord(item.item),
    )
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : crypto.randomUUID(),
      kind: item.kind as Kind,
      ownerId: item.ownerId as string,
      item: item.item as DataRecord,
      error: typeof item.error === 'string' ? item.error : 'Invalid item',
    }));
}

/** Move a poisoned queue entry and its original payload in a single storage write. */
export async function quarantineRejected(
  kind: Kind,
  ownerId: string,
  item: DataRecord,
  error: string,
  deletion?: { identity: string; deletionId: string },
): Promise<void> {
  const operation = () =>
    withSyncQueueMutation(async () => {
      const key =
        kind === 'word'
          ? STORAGE_KEYS.savedWords
          : kind === 'edit'
            ? STORAGE_KEYS.pendingWordEdits
            : STORAGE_KEYS.pendingSentences;
      const values = await readLocal<{
        [key: string]: unknown;
        wordCache?: WordCache;
        pendingWordSaveClaims?: { ownerId: string; identity: string }[];
      }>([STORAGE_KEYS.rejectedSyncItems, key, ...(deletion ? [STORAGE_KEYS.wordCache, 'pendingWordSaveClaims'] : [])]);
      const rejected = identified(values[STORAGE_KEYS.rejectedSyncItems]);
      const queue = Array.isArray(values[key]) ? (values[key] as unknown[]).filter(isRecord) : [];
      const matches = (entry: DataRecord) =>
        kind === 'word'
          ? entry.ownerId === ownerId &&
            (typeof item.queueMutationId === 'string' || typeof entry.queueMutationId === 'string'
              ? typeof item.queueMutationId === 'string' && entry.queueMutationId === item.queueMutationId
              : entry.savedAt === item.savedAt &&
                entry.word === item.word &&
                entry.sourceLanguage === item.sourceLanguage &&
                entry.targetLanguage === item.targetLanguage &&
                entry.lemma === item.lemma &&
                entry.partOfSpeech === item.partOfSpeech &&
                entry.context === item.context &&
                entry.translation === item.translation &&
                entry.phonetic === item.phonetic &&
                entry.url === item.url &&
                entry.deck === item.deck &&
                entry.id === item.id &&
                entry.revision === item.revision)
          : kind === 'edit'
            ? entry.ownerId === item.ownerId && entry.mutationId === item.mutationId
            : entry.ownerId === item.ownerId && entry.clientMutationId === item.clientMutationId;
      // A different sync may already have quarantined or retried this snapshot.
      if (!queue.some(matches)) return;
      const remaining = queue.filter((entry) => !matches(entry));
      const updates: DataRecord = { [key]: remaining };
      if (deletion) {
        // A server-confirmed deletion supersedes even an earlier uncertain POST.
        // Clear the claim and stale forms atomically with handing the draft to the Inspector.
        updates.pendingWordSaveClaims = (values.pendingWordSaveClaims || []).filter(
          (claim) => claim.ownerId !== ownerId || claim.identity !== deletion.identity,
        );
        const cache = values.wordCache;
        if (cache?.userId === ownerId) {
          const words = cache.words.filter((word) => vocabularyIdentity(word) !== deletion.identity);
          updates[STORAGE_KEYS.wordCache] = {
            ...cache,
            words,
            terms: words.map((word) => word.word),
            termsCachedAt: undefined,
          };
        }
      }
      const draft = deletion ? { ...item, deletionId: deletion.deletionId } : item;
      await writeLocal({
        ...updates,
        [STORAGE_KEYS.rejectedSyncItems]: [...rejected, { id: crypto.randomUUID(), kind, ownerId, item: draft, error }],
      });
    });
  if (kind === 'word') await withSavedWordsMutation(operation);
  else await operation();
}

export async function handleRejectedSync(
  message: DataRecord,
  sender: { id?: string; url?: string },
): Promise<DataRecord> {
  if (
    sender.id !== chrome.runtime.id ||
    ![chrome.runtime.getURL('popup.html'), chrome.runtime.getURL('vocabulary.html')].includes(sender.url || '')
  )
    throw new Error('Popup only');
  const owner = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId;
  if (!owner) throw new Error('Sign in to inspect sync errors');
  const operation = () =>
    withSyncQueueMutation(async () => {
      const values = await readLocal<Record<string, unknown>>([
        STORAGE_KEYS.session,
        STORAGE_KEYS.rejectedSyncItems,
        STORAGE_KEYS.savedWords,
        STORAGE_KEYS.pendingWordEdits,
        STORAGE_KEYS.pendingSentences,
      ]);
      if (!isRecord(values.session) || values.session.userId !== owner) throw new Error('Account changed');
      const records = identified(values.rejectedSyncItems);
      const own = records.filter((item) => item.ownerId === owner);
      if (message.type === 'list-rejected-sync') {
        await writeLocal({ [STORAGE_KEYS.rejectedSyncItems]: records });
        return { items: own };
      }
      const ids = Array.isArray(message.ids)
        ? message.ids.filter((id): id is string => typeof id === 'string')
        : typeof message.id === 'string'
          ? [message.id]
          : [];
      if (!ids.length) throw new Error('Select an item');
      if (message.type === 'clear-rejected-sync') {
        await writeLocal({
          [STORAGE_KEYS.rejectedSyncItems]: records.filter((item) => item.ownerId !== owner || !ids.includes(item.id)),
        });
        return { ok: true };
      }
      const record = own.find((item) => item.id === ids[0]);
      if (message.type !== 'retry-rejected-sync' || !record) throw new Error('Item not found');
      const patch = isRecord(message.patch) ? message.patch : {};
      const fields =
        record.kind === 'sentence'
          ? ['sourceText', 'translatedText', 'sourceLanguage', 'targetLanguage', 'sourceUrl', 'timestampMs']
          : record.kind === 'edit'
            ? ['id', 'context', 'translation']
            : [
                'word',
                'context',
                'translation',
                'phonetic',
                'deck',
                'url',
                'sourceLanguage',
                'targetLanguage',
                'lemma',
                'partOfSpeech',
              ];
      const item = { ...record.item };
      for (const field of fields)
        if (patch[field] !== undefined) {
          if (typeof patch[field] !== 'string') throw new Error('Invalid item');
          const value = patch[field].trim().normalize('NFC');
          item[field] = field === 'timestampMs' ? (value === '' ? null : Number(value)) : value;
        }
      const bounded = (name: string, max: number, required = false) =>
        typeof item[name] === 'string' &&
        String(item[name]).length <= max &&
        (!required || Boolean(String(item[name]).trim()));
      const validUrl = (name: string) => {
        if (item[name] === undefined || item[name] === '') return true;
        if (!bounded(name, 2048)) return false;
        try {
          return ['http:', 'https:'].includes(new URL(String(item[name])).protocol);
        } catch {
          return false;
        }
      };
      const validLanguage = (name: string) =>
        item[name] === undefined || (typeof item[name] === 'string' && isSupportedLanguageCode(item[name]));
      if (
        record.kind === 'sentence'
          ? !bounded('sourceText', 2000, true) ||
            !bounded('translatedText', 2000) ||
            !validUrl('sourceUrl') ||
            !validLanguage('sourceLanguage') ||
            !validLanguage('targetLanguage') ||
            (item.timestampMs != null &&
              (!Number.isInteger(item.timestampMs) ||
                Number(item.timestampMs) < 0 ||
                Number(item.timestampMs) > 864000000))
          : record.kind === 'edit'
            ? !bounded('context', 2000) ||
              !bounded('translation', 500) ||
              !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(item.id))
            : !bounded('word', 100, true) ||
              !bounded('context', 2000) ||
              !bounded('deck', 60, true) ||
              !validUrl('url') ||
              !validLanguage('sourceLanguage') ||
              !validLanguage('targetLanguage') ||
              (item.lemma !== undefined && !bounded('lemma', 100, true)) ||
              (item.partOfSpeech !== undefined && !bounded('partOfSpeech', 80, true)) ||
              (item.translation !== undefined && !bounded('translation', 500)) ||
              (item.phonetic !== undefined && !bounded('phonetic', 120))
      )
        throw new Error('Invalid item');
      const key =
        record.kind === 'word'
          ? STORAGE_KEYS.savedWords
          : record.kind === 'edit'
            ? STORAGE_KEYS.pendingWordEdits
            : STORAGE_KEYS.pendingSentences;
      const queue = Array.isArray(values[key]) ? (values[key] as unknown[]) : [];
      if (record.kind === 'word') {
        const now = Date.now();
        item.savedAt = item.savedAt === now ? now + 1 : now;
        item.queueMutationId = crypto.randomUUID();
      }
      if (record.kind === 'edit') {
        item.editedAt = Date.now();
        item.mutationId = crypto.randomUUID();
      }
      // A rejected HTTP 400 did not create a sentence; use a new ID so an older
      // in-flight response cannot remove or quarantine this repaired retry.
      if (record.kind === 'sentence') item.clientMutationId = crypto.randomUUID();
      item.ownerId = owner;
      if (record.kind === 'sentence' && queue.length >= MAX_PENDING_SENTENCES) throw new Error(SENTENCE_QUEUE_FULL);
      await writeLocal({
        [key]: [...queue, item],
        [STORAGE_KEYS.rejectedSyncItems]: records.filter((entry) => entry.id !== record.id || entry.ownerId !== owner),
      });
      return { ok: true, pending: true };
    });
  return withSavedWordsMutation(operation);
}
