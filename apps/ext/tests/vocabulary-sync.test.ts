import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const __dirname = import.meta.dirname;
const root = resolve(__dirname, '..');
const { outputFiles } = buildSync({
  stdin: {
    contents:
      'import { startBackground } from "./src/background/index.ts"; import { syncPendingReviews, fetchAllWordsFromApi } from "./src/features/vocabulary/background.ts"; import { withSavedWordsMutation, withSyncQueueMutation } from "./src/platform/storage/index.ts"; globalThis.testSyncPendingReviews = syncPendingReviews; globalThis.testFetchAllWords = fetchAllWordsFromApi; globalThis.testWithSavedWordsMutation = withSavedWordsMutation; globalThis.testWithSyncQueueMutation = withSyncQueueMutation; startBackground();',
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'chrome116',
  define: { __VOCAMORI_API_ORIGIN__: '"http://localhost:3000"' },
});
const background = outputFiles[0].text;
const wordId = '00000000-0000-4000-8000-000000000001';
const revision = '00000000-0000-4000-8000-000000000002';
const userId = 'reader';
const confirmedSchedule = {
  wordId,
  stage: 'review',
  intervalDays: 3,
  easeFactor: 2.5,
  reps: 2,
  lapses: 0,
  dueAt: '2026-12-20T12:00:00Z',
  lastReviewedAt: '2026-12-17T12:00:00Z',
};
const session = {
  userId,
  email: 'reader@example.com',
  accessToken: 'token',
  refreshToken: 'refresh',
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
};

function harness(initial, respond, initialSync = {}, hooks: Record<string, any> = {}) {
  const storage: Record<string, any> = { ...initial };
  const syncStorage = { ...initialSync };
  let onMessage;
  let mutationSequence = 98;
  const chrome = {
    runtime: {
      id: 'test',
      getURL: (path) => `chrome-extension://test/${path}`,
      onMessage: {
        addListener: (listener) => {
          onMessage = listener;
        },
      },
    },
    storage: {
      local: {
        async get(query) {
          if (query && !Array.isArray(query) && typeof query === 'object') query = JSON.parse(JSON.stringify(query));
          const result =
            typeof query === 'string'
              ? { [query]: storage[query] }
              : Array.isArray(query)
                ? Object.fromEntries(query.map((key) => [key, storage[key]]))
                : Object.fromEntries(Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback]));
          if (hooks.afterGet) await hooks.afterGet(query, result);
          return result;
        },
        async set(values) {
          Object.assign(storage, values);
        },
        async remove(keys) {
          for (const key of Array.isArray(keys) ? keys : [keys]) delete storage[key];
        },
      },
      sync: {
        async get(keys) {
          return Object.fromEntries(keys.filter((key) => key in syncStorage).map((key) => [key, syncStorage[key]]));
        },
        async set(values) {
          Object.assign(syncStorage, values);
        },
        async remove() {},
      },
    },
  };
  const context: Record<string, any> = {
    chrome,
    URL,
    TextEncoder,
    Date,
    crypto: { randomUUID: () => `00000000-0000-4000-8000-${String(++mutationSequence).padStart(12, '0')}` },
    fetch: (url, options) => respond(String(url).replace('http://localhost:3000', ''), options),
  };
  runInNewContext(background, context);
  const popup = { id: 'test', url: 'chrome-extension://test/vocabulary.html' };
  return {
    storage,
    syncReviews: context.testSyncPendingReviews,
    fetchAllWords: context.testFetchAllWords,
    withSavedWords: context.testWithSavedWordsMutation,
    withSyncQueue: context.testWithSyncQueueMutation,
    send: (message) => new Promise<any>((resolve) => onMessage(message, popup, resolve)),
    captionTerms: (url = 'https://www.youtube.com/watch?v=abcdefghijk') =>
      new Promise<any>((resolve) =>
        onMessage({ type: 'get-caption-terms', sourceLanguage: 'en', targetLanguage: 'vi' }, { tab: { url } }, resolve),
      ),
    highlights: () =>
      new Promise<any>((resolve) =>
        onMessage({ type: 'get-highlight-words' }, { tab: { url: 'https://example.com/' } }, resolve),
      ),
  };
}
const ok = (body) => ({ ok: true, status: 200, json: async () => body });

test('offline deck selection includes empty local decks and isolates owner queues', async () => {
  const { send } = harness(
    {
      savedWords: [
        { word: 'mine', deck: 'Draft', ownerId: null },
        { word: 'private', deck: 'Private', ownerId: 'other' },
      ],
    },
    async () => {
      throw new Error('Offline');
    },
    { vocabularyDecks: ['My words', 'Empty'] },
  );
  const result = await send({ type: 'list-save-decks' });
  assert.deepEqual(Array.from(result.decks), ['My words', 'Empty', 'Draft']);
});

test('a replayed word stays highlighted after its queued copy is cleared', async () => {
  const queued = {
    word: 'Exemplary',
    ownerId: userId,
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    deck: 'My words',
    savedAt: 1,
    queueMutationId: 'queued',
  };
  const { send, storage } = harness(
    {
      session,
      savedWords: [queued],
      wordCache: { userId, words: [], terms: ['existing'], cachedAt: Date.now(), termsCachedAt: Date.now() },
    },
    async (path, options) => {
      if (path === '/api/words' && options.method === 'POST') return ok({ saved: 1 });
      if (path.startsWith('/api/words?')) return ok({ words: [{ ...queued, id: wordId, revision }], nextOffset: null });
      if (path === '/api/preferences') return ok({ settings: {} });
      if (path === '/api/decks') return ok({ decks: [] });
      throw new Error(`Unexpected request ${path}`);
    },
  );
  await send({ type: 'list-words' });
  assert.equal(storage.savedWords.length, 0);
  assert.deepEqual(Array.from(storage.wordCache.terms), ['existing', 'Exemplary']);
});

test('a review from a previous Side Panel owner cannot enter the current account queue', async () => {
  const { send, storage } = harness({ session, pendingReviews: [], wordSrsMap: {} }, async () => {
    assert.fail('A rejected review must not call the API');
  });
  const rejected = await send({
    type: 'review-word',
    id: wordId,
    word: 'old-account-word',
    grade: 'good',
    expectedOwnerId: 'other',
  });
  assert.equal(rejected.error, 'Account changed');
  assert.deepEqual(storage.pendingReviews, []);
  assert.deepEqual(storage.wordSrsMap, {});
});

test('editing an offline homograph changes only the specified identity', async () => {
  const base = {
    word: 'run',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    lemma: 'run',
    deck: 'My words',
    ownerId: null,
    savedAt: 1,
  };
  const { send, storage } = harness(
    {
      savedWords: [
        { ...base, partOfSpeech: 'verb', translation: 'chạy', queueMutationId: 'verb' },
        { ...base, partOfSpeech: 'noun', translation: 'cuộc chạy', queueMutationId: 'noun' },
      ],
    },
    async () => {
      throw new Error('Offline');
    },
  );
  await send({
    type: 'update-word',
    word: 'run',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    lemma: 'run',
    partOfSpeech: 'noun',
    queueMutationId: 'noun',
    context: 'A long run',
    translation: 'mới',
    expectedOwnerId: null,
  });
  assert.equal(storage.savedWords[0].translation, 'chạy');
  assert.equal(storage.savedWords[1].translation, 'mới');
});

test('renaming a deck updates the owning pending saves before replay', async () => {
  const sent = [];
  const { send, storage } = harness(
    {
      session,
      savedWords: [
        { word: 'word', ownerId: userId, deck: 'Old', savedAt: 1, queueMutationId: 'old' },
        { word: 'other', ownerId: 'other', deck: 'Old', savedAt: 1 },
      ],
      saveDeckCache: { ownerId: userId, decks: ['My words', 'Old'] },
    },
    async (path, options) => {
      if (path === '/api/decks') return ok({ decks: [] });
      if (path === '/api/preferences') return ok({ settings: {} });
      if (path.startsWith('/api/words?')) return ok({ words: [], nextOffset: null });
      if (path === '/api/words' && options.method === 'POST') {
        sent.push(...JSON.parse(options.body).words);
        return ok({ saved: 1 });
      }
      throw new Error(`Unexpected ${path}`);
    },
  );
  await send({ type: 'rename-deck', deck: 'Old', newName: 'New' });
  assert.equal(storage.savedWords[0].deck, 'New');
  assert.equal(storage.savedWords[1].deck, 'Old');
  await send({ type: 'list-words' });
  assert.equal(sent[0].deck, 'New');
});

test('offline account deck list combines owner cache, preferences and pending words', async () => {
  const { send } = harness(
    {
      session,
      saveDeckCache: { ownerId: userId, decks: ['My words', 'Cached'] },
      preferencesCache: { userId, settings: { vocabularyDecks: ['Offline'] } },
      savedWords: [
        { word: 'one', ownerId: userId, deck: 'Pending' },
        { word: 'two', ownerId: 'other', deck: 'Private' },
      ],
    },
    async () => {
      throw new Error('Offline');
    },
  );
  const result = await send({ type: 'list-save-decks' });
  assert.deepEqual(Array.from(result.decks), ['My words', 'Cached', 'Offline', 'Pending']);
});

test("deleting a deck moves only its owner's queued words and removes its cached name", async () => {
  const { send, storage } = harness(
    {
      session,
      savedWords: [
        { word: 'mine', ownerId: userId, deck: 'Draft', savedAt: 1 },
        { word: 'other', ownerId: 'other', deck: 'Draft', savedAt: 1 },
      ],
      saveDeckCache: { ownerId: userId, decks: ['My words', 'Draft'] },
      preferencesCache: { userId, settings: { vocabularyDecks: ['My words', 'Draft'], activeDeck: 'Draft' } },
      pendingPreferencesByOwner: {
        [userId]: { vocabularyDecks: ['My words', 'Draft'], activeDeck: 'Draft' },
        other: { vocabularyDecks: ['Draft'] },
      },
    },
    async () => ok({}),
  );
  await send({ type: 'delete-deck', deck: 'draft' });
  assert.equal(storage.savedWords[0].deck, 'My words');
  assert.equal(storage.savedWords[1].deck, 'Draft');
  assert.deepEqual(Array.from(storage.saveDeckCache.decks), ['My words']);
  assert.equal(storage.preferencesCache.settings.activeDeck, 'My words');
  assert.deepEqual(Array.from(storage.pendingPreferencesByOwner[userId].vocabularyDecks), ['My words']);
  assert.deepEqual(Array.from(storage.pendingPreferencesByOwner.other.vocabularyDecks), ['Draft']);
});

test('an ambiguous legacy offline edit is rejected without changing either word', async () => {
  const { send, storage } = harness(
    {
      savedWords: [
        { word: 'run', partOfSpeech: 'noun', translation: 'noun' },
        { word: 'run', partOfSpeech: 'verb', translation: 'verb' },
      ],
    },
    async () => {
      throw new Error('Offline');
    },
  );
  const result = await send({ type: 'update-word', word: 'run', context: '', translation: 'new' });
  assert.match(result.error, /specific saved word/);
  assert.deepEqual(
    storage.savedWords.map((item) => item.translation),
    ['noun', 'verb'],
  );
});

test('deck rename waits for an in-flight word save to finish', async () => {
  let releaseSave, markStarted;
  const started = new Promise<any>((resolve) => {
    markStarted = resolve;
  });
  const blocked = new Promise<any>((resolve) => {
    releaseSave = resolve;
  });
  let deckWrites = 0;
  const { send } = harness(
    { session, savedWords: [{ word: 'one', ownerId: userId, deck: 'Draft', savedAt: 1, queueMutationId: 'old' }] },
    async (path, options) => {
      if (path === '/api/preferences') return ok({ settings: {} });
      if (path === '/api/words' && options.method === 'POST') {
        markStarted();
        await blocked;
        return ok({ saved: 1 });
      }
      if (path === '/api/decks') {
        if (options?.method === 'PATCH') deckWrites++;
        return ok({ decks: [] });
      }
      if (path.startsWith('/api/words?')) return ok({ words: [], nextOffset: null });
      throw new Error(`Unexpected ${path}`);
    },
  );
  const listing = send({ type: 'list-words' });
  await started;
  const result = await send({ type: 'rename-deck', deck: 'Draft', newName: 'Final' });
  assert.match(result.error, /pending word sync/);
  assert.equal(deckWrites, 0);
  releaseSave();
  await listing;
});

test('concurrent sync calls serialize edits and rerun for work queued during a pass', async () => {
  let unblock, started;
  const blocked = new Promise<any>((resolve) => {
    unblock = resolve;
  });
  const firstStarted = new Promise<any>((resolve) => {
    started = resolve;
  });
  const sent = [];
  let concurrent = 0,
    maximum = 0;
  const initialEdit = {
    mutationId: 'first',
    id: wordId,
    word: 'one',
    ownerId: userId,
    editedAt: 1,
    context: 'first',
    translation: '',
  };
  const { send, storage } = harness({ session, pendingWordEdits: [initialEdit] }, async (path, options) => {
    if (path === '/api/preferences') return ok({ settings: {} });
    if (path === '/api/decks') return ok({ decks: [] });
    if (path.startsWith('/api/words?')) return ok({ words: [], nextOffset: null });
    if (path === `/api/words/${wordId}` && options.method === 'PATCH') {
      concurrent++;
      maximum = Math.max(maximum, concurrent);
      sent.push(JSON.parse(options.body).context);
      if (sent.length === 1) {
        started();
        await blocked;
      }
      concurrent--;
      return ok({});
    }
    throw new Error(`Unexpected ${path}`);
  });
  const first = send({ type: 'list-words' });
  await firstStarted;
  const edit = send({ type: 'update-word', id: wordId, word: 'one', context: 'second', translation: '' });
  const otherCalls = Array.from({ length: 4 }, () => send({ type: 'list-words' }));
  // Wait until the new operation has actually entered the durable queue.
  for (
    let attempt = 0;
    attempt < 1000 && !storage.pendingWordEdits.some((item) => item.context === 'second');
    attempt++
  ) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  assert.ok(storage.pendingWordEdits.some((item) => item.context === 'second'));
  unblock();
  await Promise.all([first, edit, ...otherCalls]);
  assert.deepEqual(sent, ['first', 'second']);
  assert.equal(maximum, 1);
  assert.equal(storage.pendingWordEdits.length, 0);
});

test('a failed sync releases its lock so a later attempt can replay the queue', async () => {
  let attempts = 0;
  const queued = {
    mutationId: 'first',
    id: wordId,
    word: 'one',
    ownerId: userId,
    editedAt: 1,
    context: 'first',
    translation: '',
  };
  const { send, storage } = harness({ session, pendingWordEdits: [queued] }, async (path, options) => {
    if (path === '/api/preferences') return ok({ settings: {} });
    if (path === '/api/decks') return ok({ decks: [] });
    if (path.startsWith('/api/words?')) return ok({ words: [], nextOffset: null });
    if (path === `/api/words/${wordId}` && options.method === 'PATCH') {
      if (++attempts === 1) throw new Error('Offline');
      return ok({});
    }
    throw new Error(`Unexpected ${path}`);
  });
  await send({ type: 'list-words' });
  assert.equal(storage.pendingWordEdits.length, 1);
  await send({ type: 'list-words' });
  assert.equal(attempts, 2);
  assert.equal(storage.pendingWordEdits.length, 0);
});

test("review sync retains the first owner's queue when the account changes in flight", async () => {
  let release, markStarted;
  const blocked = new Promise<any>((resolve) => {
    release = resolve;
  });
  const started = new Promise<any>((resolve) => {
    markStarted = resolve;
  });
  const sent = [];
  const review = (ownerId, clientMutationId) => ({
    ownerId,
    clientMutationId,
    wordId,
    word: 'one',
    grade: 'good',
    reviewedAt: 1,
  });
  const { storage, syncReviews } = harness(
    { session, pendingReviews: [review(userId, 'first'), review('other', 'second')] },
    async (path, options) => {
      assert.equal(path, '/api/reviews');
      sent.push({ id: JSON.parse(options.body).clientMutationId, auth: options.headers.Authorization });
      if (sent.length === 1) {
        markStarted();
        await blocked;
      }
      return ok({ review: confirmedSchedule });
    },
  );
  const first = syncReviews();
  await started;
  storage.session = { ...session, userId: 'other', accessToken: 'other-token' };
  const more = Array.from({ length: 4 }, () => syncReviews());
  release();
  const settled = await Promise.allSettled([first, ...more]);
  assert.equal(settled[0].status, 'rejected');
  assert.ok(
    settled.slice(1).every((result) => result.status === 'fulfilled'),
    'later callers receive their own rerun even after an earlier failure',
  );
  assert.deepEqual(sent, [
    { id: 'first', auth: 'Bearer token' },
    { id: 'second', auth: 'Bearer other-token' },
  ]);
  assert.equal(storage.pendingReviews.length, 1);
  assert.equal(storage.pendingReviews[0].ownerId, userId);
});

test('offline move and rejected-word processing use the same lock order', async () => {
  let acquired, release, readCache;
  const held = new Promise<any>((resolve) => {
    acquired = resolve;
  });
  const proceed = new Promise<any>((resolve) => {
    release = resolve;
  });
  const cacheRead = new Promise<any>((resolve) => {
    readCache = resolve;
  });
  const cached = { id: wordId, word: 'one', deck: 'Old', context: '', savedAt: 1, ownerId: userId };
  const h = harness(
    { session, wordCache: { userId, words: [cached] } },
    async () => {
      throw new Error('Offline');
    },
    {},
    {
      async afterGet(query) {
        if (query === 'wordCache') readCache();
      },
    },
  );
  // Rejected-word processing takes the saved-word lock, then the sync-queue lock.
  const rejection = h.withSavedWords(async () => {
    acquired();
    await proceed;
    await h.withSyncQueue(async () => {});
  });
  await held;
  const move = h.send({ type: 'move-word', id: wordId, word: 'one', deck: 'New' });
  await cacheRead;
  for (let i = 0; i < 10; i++) await new Promise<void>((resolve) => setImmediate(resolve));
  release();
  let timer;
  const result = await Promise.race([
    Promise.all([rejection, move]),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('queue locks deadlocked')), 2000);
    }),
  ]).finally(() => clearTimeout(timer));
  assert.equal(result[1].ok, true);
  assert.equal(h.storage.savedWords[0].deck, 'New');
});

test('concurrent review syncs coalesce and replay newly queued grades in order', async () => {
  let release, markStarted;
  const blocked = new Promise<any>((resolve) => {
    release = resolve;
  });
  const started = new Promise<any>((resolve) => {
    markStarted = resolve;
  });
  const sent = [];
  const review = (clientMutationId) => ({
    ownerId: userId,
    clientMutationId,
    wordId,
    word: 'one',
    grade: 'good',
    reviewedAt: sent.length + 1,
  });
  const { storage, syncReviews } = harness({ session, pendingReviews: [review('first')] }, async (_path, options) => {
    sent.push(JSON.parse(options.body).clientMutationId);
    if (sent.length === 1) {
      markStarted();
      await blocked;
    }
    return ok({ review: confirmedSchedule });
  });
  const first = syncReviews();
  await started;
  storage.pendingReviews.push(review('second'));
  const more = Array.from({ length: 4 }, () => syncReviews());
  release();
  await Promise.all([first, ...more]);
  assert.deepEqual(sent, ['first', 'second']);
  assert.equal(storage.pendingReviews.length, 0);
});

test("concurrent offline grades are queued atomically without replacing another owner's review", async () => {
  const foreign = {
    ownerId: 'other',
    clientMutationId: 'other-grade',
    wordId,
    word: 'one',
    grade: 'hard',
    reviewedAt: 1,
  };
  const { storage, send } = harness({ session, pendingReviews: [foreign] }, async () => {
    throw new Error('Offline');
  });
  const result = await Promise.all([
    send({ type: 'review-word', id: wordId, word: 'one', grade: 'good' }),
    send({ type: 'review-word', id: wordId, word: 'one', grade: 'good' }),
  ]);
  assert.ok(result.every((item) => item.ok && item.pending));
  const own = storage.pendingReviews.filter((item) => item.ownerId === userId);
  assert.equal(own.length, 2);
  assert.notEqual(own[0].clientMutationId, own[1].clientMutationId);
  assert.equal(storage.pendingReviews.filter((item) => item.ownerId === 'other').length, 1);
  assert.equal(storage.wordSrsMap[`${userId}:${wordId}`].reps, 2);
});

test('a review is not queued under another user when the account switches before enqueue', async () => {
  let release,
    started,
    blocked = false;
  const gate = new Promise<any>((resolve) => {
    release = resolve;
  });
  const captured = new Promise<any>((resolve) => {
    started = resolve;
  });
  const { storage, send } = harness(
    { session },
    async () => {
      throw new Error('Offline');
    },
    {},
    {
      async afterGet(query) {
        if (!blocked && query === 'session') {
          blocked = true;
          started();
          await gate;
        }
      },
    },
  );
  const request = send({ type: 'review-word', id: wordId, word: 'one', grade: 'good' });
  await captured;
  storage.session = { ...session, userId: 'other' };
  release();
  assert.match((await request).error, /Account changed/);
  assert.equal(storage.pendingReviews, undefined);
  assert.equal(storage.wordSrsMap, undefined);
});

test('invalid queued word is isolated while valid words continue syncing', async () => {
  const item = (word) => ({ word, context: '', url: '', deck: 'My words', savedAt: 1, ownerId: userId });
  const { send, storage } = harness(
    { session, savedWords: [item('invalid'), item('valid')] },
    async (path, options) => {
      if (path === '/api/preferences') return ok({ settings: {} });
      if (path === '/api/decks') return ok({ decks: [] });
      if (path.startsWith('/api/words?')) return ok({ words: [], nextOffset: null });
      if (path === '/api/words' && options.method === 'POST') {
        const words = JSON.parse(options.body).words;
        if (words.some((word) => word.word === 'invalid'))
          return { ok: false, status: 400, json: async () => ({ error: 'Invalid word' }) };
        return ok({ saved: words.length });
      }
      throw new Error(`Unexpected request ${path}`);
    },
  );
  await send({ type: 'list-words' });
  assert.equal(storage.savedWords.length, 0);
  assert.equal(storage.rejectedSyncItems.length, 1);
  assert.equal(storage.rejectedSyncItems[0].item.word, 'invalid');
  assert.equal(storage.rejectedSyncItems[0].ownerId, userId);
});

test('isolating a rejected word preserves a same-spelling queued word with a different part of speech', async () => {
  const base = {
    word: 'record',
    context: '',
    url: '',
    deck: 'My words',
    savedAt: 1,
    ownerId: userId,
    sourceLanguage: 'en',
    targetLanguage: 'vi',
  };
  const { send, storage } = harness(
    {
      session,
      savedWords: [
        { ...base, partOfSpeech: 'noun' },
        { ...base, partOfSpeech: 'verb' },
      ],
    },
    async (path, options) => {
      if (path === '/api/preferences') return ok({ settings: {} });
      if (path === '/api/decks') return ok({ decks: [] });
      if (path.startsWith('/api/words?')) return ok({ words: [], nextOffset: null });
      if (path === '/api/words' && options.method === 'POST') {
        const words = JSON.parse(options.body).words;
        if (words.length > 1 || words[0].partOfSpeech === 'noun')
          return { ok: false, status: 400, json: async () => ({ error: 'Invalid word' }) };
        throw new Error('Offline');
      }
      throw new Error(`Unexpected request ${path}`);
    },
  );
  await send({ type: 'list-words' });
  assert.equal(storage.rejectedSyncItems.length, 1);
  assert.equal(storage.rejectedSyncItems[0].item.partOfSpeech, 'noun');
  assert.equal(storage.savedWords.length, 1);
  assert.equal(storage.savedWords[0].partOfSpeech, 'verb');
});

test('failed preference updates remain queued for their owner only', async () => {
  let offline = true;
  const writes = [];
  const { send, storage } = harness({ session }, async (path, options) => {
    if (path === '/api/preferences') {
      if (offline) throw new Error('Offline');
      if (options.method === 'PATCH') writes.push(JSON.parse(options.body));
      return ok({ settings: options.method === 'PATCH' ? JSON.parse(options.body) : {} });
    }
    if (path === '/api/decks') return ok({ decks: [] });
    if (path.startsWith('/api/words?')) return ok({ words: [], nextOffset: null });
    throw new Error(`Unexpected request ${path}`);
  });
  await send({ type: 'sync-preferences', patch: { targetLanguage: 'ja' } });
  assert.equal(storage.pendingPreferencesByOwner.reader.targetLanguage, 'ja');
  storage.session = { ...session, userId: 'other' };
  offline = false;
  await send({ type: 'list-words' });
  assert.equal(writes.length, 0);
  storage.session = session;
  await send({ type: 'list-words' });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].targetLanguage, 'ja');
  assert.equal(Object.keys(storage.pendingPreferencesByOwner.reader).length, 0);
});

test('offline edit is retried for its owner and retains an intentionally empty meaning', async () => {
  let online = false;
  const sent = [];
  const word = {
    id: wordId,
    word: 'subtle',
    context: 'before',
    translation: 'old',
    url: '',
    savedAt: 1,
    deck: 'My words',
  };
  const { send, storage } = harness(
    { session, wordCache: { userId, words: [word], cachedAt: Date.now() } },
    async (path, options) => {
      if (path === '/api/preferences') return ok({ settings: {} });
      if (path === '/api/decks') return ok({ decks: [] });
      if (path.startsWith('/api/words?')) return ok({ words: [word], nextOffset: null });
      if (path === `/api/words/${wordId}` && options.method === 'PATCH') {
        sent.push(JSON.parse(options.body));
        if (!online) throw new Error('Offline');
        return ok({ ok: true });
      }
      throw new Error(`Unexpected request ${path}`);
    },
  );
  assert.equal(
    (await send({ type: 'update-word', id: wordId, word: word.word, context: 'after', translation: '' })).pending,
    true,
  );
  assert.equal(storage.pendingWordEdits.length, 1);
  storage.session = { ...session, userId: 'other' };
  online = true;
  await send({ type: 'list-words' });
  assert.equal(sent.length, 1);
  storage.session = session;
  await send({ type: 'list-words' });
  assert.equal(sent.length, 2);
  assert.equal(sent[1].translation, '');
  assert.equal(storage.pendingWordEdits.length, 0);
});

test('Side Panel loads every vocabulary page after the 500-word boundary', async () => {
  const offsets = [];
  const { send, storage } = harness({ session }, async (path) => {
    if (path === '/api/preferences') return ok({ settings: {} });
    if (path === '/api/decks') return ok({ decks: [] });
    const offset = Number(new URL(path, 'http://localhost').searchParams.get('offset'));
    offsets.push(offset);
    const length = offset < 1000 ? 500 : 1;
    return ok({
      words: Array.from({ length }, (_, index) => ({
        id: `${offset + index}`,
        word: `word${offset + index}`,
        deck: 'My words',
        savedAt: 1,
      })),
      nextOffset: length === 500 ? offset + 500 : null,
    });
  });
  const result = await send({ type: 'list-words' });
  assert.equal(result.words.length, 1001);
  assert.deepEqual(offsets, [0, 500, 1000]);
  assert.equal(storage.wordCache.words.length, 1001);
});

test('Side Panel rejects a repeated multi-page vocabulary cursor', async () => {
  let requests = 0;
  const { fetchAllWords } = harness({ session }, async () => {
    requests++;
    return ok({ words: [], nextCursor: requests % 2 ? 'first' : 'second' });
  });
  await assert.rejects(fetchAllWords(), /Invalid vocabulary cursor/);
  assert.equal(requests, 3);
});

test('offline deletion stays hidden, retries, and never crosses account owners', async () => {
  let online = false;
  let deletions = 0;
  const word = { id: wordId, revision, word: 'subtle', context: '', url: '', savedAt: 1, deck: 'My words' };
  const { send, storage } = harness(
    { session, wordCache: { userId, words: [word], cachedAt: Date.now() } },
    async (path, options) => {
      if (path === '/api/preferences') return ok({ settings: {} });
      if (path === `/api/words/${wordId}?revision=${revision}` && options.method === 'DELETE') {
        deletions++;
        if (!online) throw new Error('Offline');
        return ok({ ok: true });
      }
      if (path.startsWith('/api/words?offset=')) return ok({ words: [], nextOffset: null });
      throw new Error(`Unexpected request ${path}`);
    },
  );
  assert.equal(
    (
      await send({
        type: 'delete-word',
        id: wordId,
        revision,
        word: 'subtle',
        wordIdentity: 'en\u0000subtle\u0000unknown\u0000vi',
      })
    ).pending,
    true,
  );
  assert.equal(storage.pendingDeletions.length, 1);
  assert.equal((await send({ type: 'list-words' })).words.length, 0);
  const attemptsBeforeSwitch = deletions;
  storage.session = { ...session, userId: 'other' };
  online = true;
  await send({ type: 'list-words' });
  assert.equal(deletions, attemptsBeforeSwitch, 'another account must not retry the tombstone');
  assert.equal(storage.pendingDeletions.length, 1);
  storage.session = session;
  await send({ type: 'list-words' });
  assert.equal(deletions, attemptsBeforeSwitch + 1);
  assert.equal(storage.pendingDeletions.length, 0);
});

test('deleting one language keeps a same-spelled word in another language', async () => {
  const words = [
    {
      id: wordId,
      revision,
      word: 'fine',
      sourceLanguage: 'en',
      targetLanguage: 'vi',
      context: '',
      url: '',
      savedAt: 1,
      deck: 'My words',
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      word: 'fine',
      sourceLanguage: 'en',
      targetLanguage: 'ja',
      context: '',
      url: '',
      savedAt: 1,
      deck: 'My words',
    },
  ];
  const { send, storage } = harness({ session, wordCache: { userId, words, cachedAt: Date.now() } }, async (path) => {
    if (path === '/api/preferences') return ok({ settings: {} });
    throw new Error('Offline');
  });
  await send({
    type: 'delete-word',
    id: wordId,
    revision,
    word: 'fine',
    wordIdentity: 'en\u0000fine\u0000unknown\u0000vi',
  });
  const result = await send({ type: 'list-words' });
  assert.equal(result.words.length, 1);
  assert.equal(result.words[0].targetLanguage, 'ja');
  assert.equal(storage.pendingDeletions.length, 1);
});

test('deleting a synced word also cancels its pending save in the same language', async () => {
  const word = {
    id: wordId,
    revision,
    word: 'fine',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    context: '',
    url: '',
    savedAt: 1,
    deck: 'My words',
  };
  const { id: _id, ...queued } = word;
  const { send, storage } = harness(
    {
      session,
      savedWords: [{ ...queued, ownerId: userId }],
      wordCache: { userId, words: [word], cachedAt: Date.now() },
    },
    async () => {
      throw new Error('Offline');
    },
  );
  await send({
    type: 'delete-word',
    id: wordId,
    revision,
    word: 'fine',
    targetLanguage: 'vi',
    wordIdentity: 'en\u0000fine\u0000unknown\u0000vi',
    queuedSavedAt: 1,
  });
  assert.equal(storage.savedWords.length, 0);
  assert.equal(storage.pendingDeletions.length, 1);
});

test('review retries the same mutation ID and keeps the latest SRS', async () => {
  let online = false;
  const mutationIds = [];
  const word = {
    id: wordId,
    word: 'subtle',
    context: '',
    url: '',
    savedAt: 1,
    deck: 'My words',
    srs: { stage: 'new', intervalDays: 0, easeFactor: 2.5, reps: 0, lapses: 0, dueAt: 0, lastReviewedAt: 0 },
  };
  const { send, storage } = harness(
    { session, wordCache: { userId, words: [word], cachedAt: Date.now() } },
    async (path, options) => {
      if (path === '/api/preferences') return ok({ settings: {} });
      if (path === '/api/reviews') {
        mutationIds.push(JSON.parse(options.body).clientMutationId);
        if (!online) throw new Error('Offline');
        return ok({
          review: {
            stage: 'review',
            intervalDays: 1,
            easeFactor: 2.5,
            reps: 1,
            lapses: 0,
            dueAt: new Date(Date.now() + 86400000).toISOString(),
            lastReviewedAt: new Date().toISOString(),
          },
        });
      }
      if (path.startsWith('/api/words?offset=')) return ok({ words: [word], nextOffset: null });
      throw new Error(`Unexpected request ${path}`);
    },
  );
  assert.equal((await send({ type: 'review-word', id: wordId, word: 'subtle', grade: 'good' })).pending, true);
  assert.equal(storage.pendingReviews.length, 1);
  online = true;
  const result = await send({ type: 'list-words' });
  assert.deepEqual(mutationIds, [mutationIds[0], mutationIds[0]]);
  assert.equal(storage.pendingReviews.length, 0);
  assert.equal(result.words[0].srs.reps, 1);
});

test('a partially synced review batch keeps the later offline grade visible', async () => {
  let online = false;
  let sent = 0;
  const word = {
    id: wordId,
    word: 'subtle',
    context: '',
    url: '',
    savedAt: 1,
    deck: 'My words',
    srs: { stage: 'new', intervalDays: 0, easeFactor: 2.5, reps: 0, lapses: 0, dueAt: 0, lastReviewedAt: 0 },
  };
  const { send, storage } = harness(
    { session, wordCache: { userId, words: [word], cachedAt: Date.now() } },
    async (path) => {
      if (path === '/api/preferences') return ok({ settings: {} });
      if (path === '/api/reviews') {
        if (!online) throw new Error('Offline');
        sent++;
        if (sent === 2) throw new Error('Intermittent failure');
        return ok({
          review: {
            stage: 'review',
            intervalDays: 1,
            easeFactor: 2.5,
            reps: 1,
            lapses: 0,
            dueAt: new Date(Date.now() + 86400000).toISOString(),
            lastReviewedAt: new Date().toISOString(),
          },
        });
      }
      if (path.startsWith('/api/words?offset=')) return ok({ words: [word], nextOffset: null });
      throw new Error(`Unexpected request ${path}`);
    },
  );
  await send({ type: 'review-word', id: wordId, word: 'subtle', grade: 'good' });
  await send({ type: 'review-word', id: wordId, word: 'subtle', grade: 'good' });
  assert.equal(storage.pendingReviews.length, 2);
  online = true;
  const result = await send({ type: 'list-words' });
  assert.equal(storage.pendingReviews.length, 1);
  assert.equal(result.words[0].srs.reps, 2);
});

test('an offline phrase can be saved, graded and removed by its exact queued identity', async () => {
  const item = {
    word: 'gave up',
    lemma: 'give up',
    partOfSpeech: 'phrase',
    translation: 'từ bỏ',
    context: 'She gave up.',
    deck: 'Expressions',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
  };
  const { send, storage } = harness({ session }, async () => {
    throw new Error('Offline');
  });
  const saved = await send({ type: 'save-word', item });
  assert.equal(saved.pending, true);
  const queued = storage.savedWords[0];
  assert.equal(queued.word, item.word);
  assert.equal(queued.lemma, item.lemma);
  assert.equal(queued.partOfSpeech, 'phrase');
  assert.equal(queued.deck, item.deck);
  const grade = await send({ type: 'review-word', word: item.word, grade: 'good', expectedOwnerId: userId });
  assert.equal(grade.srs.reps, 1);
  const deletion = {
    type: 'delete-word',
    word: item.word,
    wordIdentity: 'en\u0000give up\u0000phrase\u0000vi',
    queueMutationId: queued.queueMutationId,
  };
  await send({ ...deletion, wordIdentity: 'en\u0000give up\u0000phrase\u0000ja' });
  assert.equal(storage.savedWords.length, 1);
  assert.equal((await send(deletion)).ok, true);
  assert.equal(storage.savedWords.length, 0);
});

test('a deployment sign-in page or invalid acknowledgement cannot discard a queued word', async () => {
  for (const response of [
    new Response('<html>Sign in</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    new Response('<html>Protected</html>', { status: 401 }),
    Response.json(null),
    Response.json({}),
    Response.json({ saved: 0 }),
  ]) {
    let ready = false;
    const { send, storage } = harness({ session }, async (path, options) => {
      if (path === '/api/words' && options.method === 'POST') return ready ? ok({ saved: 1 }) : response;
      return ok({ words: [], settings: {}, decks: [] });
    });
    const initial = await send({ type: 'save-word', item: { word: 'durable', context: 'offline', deck: 'Study' } });
    assert.equal(initial.pending, true);
    assert.equal(storage.session.userId, userId);
    assert.equal(storage.savedWords[0].deck, 'Study');
    assert.equal(storage.pendingWordSaveClaims.length, 1);
    ready = true;
    await send({ type: 'list-words' });
    assert.equal(storage.savedWords.length, 0);
    assert.equal(storage.pendingWordSaveClaims.length, 0);
  }
});

test('reconnecting sends a whole phrase once and retains its Deck, translation and review identity', async () => {
  const item = {
    word: 'made a decision',
    lemma: 'make a decision',
    partOfSpeech: 'phrase',
    translation: 'đưa ra quyết định',
    context: 'They made a decision.',
    deck: 'Work',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
  };
  let online = false;
  const sent = [];
  const { send, storage } = harness({ session }, async (path, options) => {
    if (!online) throw new Error('Offline');
    if (path === '/api/words' && options.method === 'POST') {
      sent.push(...JSON.parse(options.body).words);
      return ok({ saved: 1 });
    }
    if (path.startsWith('/api/words?')) return ok({ words: [{ ...item, id: wordId, revision }], nextOffset: null });
    if (path === '/api/decks') return ok({ decks: [] });
    if (path === '/api/preferences') return ok({ settings: {} });
    throw new Error('Unexpected path ' + path);
  });
  assert.equal((await send({ type: 'save-word', item })).pending, true);
  online = true;
  const result = await send({ type: 'list-words' });
  assert.equal(sent.length, 1);
  for (const [key, value] of Object.entries(item)) assert.equal(sent[0][key], value);
  assert.equal(result.words[0].id, wordId);
  assert.equal(storage.savedWords.length, 0);
  online = false;
  const review = await send({
    type: 'review-word',
    word: item.word,
    id: wordId,
    grade: 'good',
    expectedOwnerId: userId,
  });
  assert.equal(review.pending, true);
  assert.equal(storage.pendingReviews[0].wordId, wordId);
  assert.equal(storage.pendingReviews[0].word, item.word);
});

test('local-only grades for unsynced words stay separate across accounts and anonymous sessions', async () => {
  const entry = { word: 'gave up', deck: 'My words', context: '', savedAt: 1 };
  const { send, storage } = harness(
    {
      session,
      savedWords: [userId, 'other'].map((ownerId) => ({ ...entry, ownerId })),
    },
    async () => {
      throw new Error('Offline');
    },
  );
  const grade = { type: 'review-word', word: entry.word, grade: 'good' };
  assert.equal((await send(grade)).srs.reps, 1);
  assert.equal((await send({ type: 'list-words' })).words[0].srs.reps, 1);
  storage.session = { ...session, userId: 'other' };
  assert.equal((await send({ type: 'list-words' })).words[0].srs, undefined);
  assert.equal((await send(grade)).srs.reps, 1);
  delete storage.session;
  assert.equal((await send(grade)).srs.reps, 1);
  storage.session = session;
  assert.equal((await send(grade)).srs.reps, 2);
  assert.equal(storage.pendingReviews, undefined);
});

test('an online rating uses the server schedule when another device already reviewed the word', async () => {
  const { send, storage } = harness({ session }, async () => ok({ review: confirmedSchedule }));
  const result = await send({ type: 'review-word', id: wordId, word: 'hello', grade: 'good' });
  assert.equal(result.ok, true);
  assert.equal(result.srs.reps, 2);
  assert.equal(result.srs.intervalDays, 3);
  assert.equal(result.srs.dueAt, Date.parse(confirmedSchedule.dueAt));
  assert.deepEqual(result.srs, storage.wordSrsMap[`${userId}:${wordId}`]);
});

test('a deleted word does not count as a successful review or erase a different owner’s queue', async () => {
  const other = { ownerId: 'other', wordId, clientMutationId: '00000000-0000-4000-8000-000000000099' };
  const { send, storage } = harness({ session, pendingReviews: [other] }, async () => ({
    ok: false,
    status: 404,
    json: async () => ({ error: 'Word not found' }),
  }));
  const result = await send({ type: 'review-word', id: wordId, word: 'hello', grade: 'good' });
  assert.match(result.error, /Word not found/);
  assert.equal(storage.pendingReviews.length, 1);
  assert.equal(storage.pendingReviews[0].ownerId, 'other');
  assert.equal(storage.wordSrsMap[`${userId}:${wordId}`], undefined);
});

test('a missing confirmation retains the review until the same mutation receives a schedule', async () => {
  const attempts = [];
  const { send, storage, syncReviews } = harness({ session }, async (_path, options) => {
    attempts.push(JSON.parse(options.body));
    return attempts.length === 1 ? ok({}) : ok({ review: confirmedSchedule });
  });
  const result = await send({ type: 'review-word', id: wordId, word: 'hello', grade: 'good' });
  assert.equal(result.pending, true);
  assert.equal(storage.pendingReviews.length, 1);
  await syncReviews();
  assert.deepEqual(attempts[1], attempts[0]);
  assert.equal(storage.pendingReviews.length, 0);
});

test('highlights follow the signed-in library after a remote replacement and exclude unclaimed saves', async () => {
  const { send, highlights, storage } = harness(
    {
      session,
      savedWords: [{ word: 'private', ownerId: null }],
      wordCache: { userId, words: [{ id: wordId, word: 'old' }], terms: ['old', 'older'], termsCachedAt: Date.now() },
    },
    async (path) => {
      if (path === '/api/words?view=terms') return ok({ words: ['next', 'nexts'] });
      if (path.startsWith('/api/words?')) return ok({ words: [{ word: 'next', id: revision }] });
      return ok({ settings: {}, decks: [] });
    },
  );
  assert.deepEqual(Array.from((await highlights()).words), ['old', 'older']);
  await send({ type: 'list-words' });
  assert.deepEqual(Array.from((await highlights()).words), ['next', 'nexts']);
  delete storage.session;
  assert.deepEqual(Array.from((await highlights()).words), ['private']);
});

test('a missing remote word rejects the edit visibly and leaves the next save free to sync', async () => {
  const { send, storage } = harness({ session }, async (path, options) => {
    if (path === '/api/words/' + wordId)
      return { ok: false, status: 404, json: async () => ({ error: 'Word not found' }) };
    if (path === '/api/words' && options.method === 'POST') return ok({ saved: 1 });
    throw new Error('Unexpected request');
  });
  const result = await send({ type: 'update-word', id: wordId, word: 'missing', context: '', translation: 'retain' });
  assert.match(result.error, /no longer exists/);
  assert.equal(storage.rejectedSyncItems[0].item.translation, 'retain');
  assert.equal(storage.pendingWordEdits.length, 0);
  assert.equal((await send({ type: 'save-word', item: { word: 'next', context: '' } })).pending, undefined);
  assert.equal(storage.savedWords.length, 0);
});

test('a queued Deck change patches only the existing ID between new captures', async () => {
  const saved = (word, savedAt) => ({ ownerId: userId, word, savedAt, deck: 'Travel', context: 'stale' });
  const moved = { ...saved('moved', 2), id: wordId, revision };
  const requests = [];
  const { send, storage } = harness(
    { session, savedWords: [saved('before', 1), moved, saved('after', 3)] },
    async (path, options) => {
      if (options.method === 'POST' || options.method === 'PATCH') {
        const body = JSON.parse(options.body);
        requests.push([path, options.method, body.words?.map((item) => item.word) ?? body]);
        if (options.method === 'PATCH')
          return { ok: false, status: 404, json: async () => ({ error: 'Word not found' }) };
        return ok({ saved: 1 });
      }
      return ok({ words: [], decks: [], settings: {} });
    },
  );
  await send({ type: 'list-words' });
  assert.deepEqual(requests, [
    ['/api/words', 'POST', ['before']],
    ['/api/words/' + wordId, 'PATCH', { deck: 'Travel' }],
    ['/api/words', 'POST', ['after']],
  ]);
  assert.equal(storage.rejectedSyncItems[0].item.id, wordId);
  assert.equal(storage.pendingWordSaveClaims.length, 0);
  assert.equal(storage.savedWords.length, 0);
});

test('changing the Deck again after reconnect supersedes an older queued move', async () => {
  const prior = { id: wordId, revision, ownerId: userId, word: 'move', context: '', deck: 'Travel', savedAt: 1 };
  const destinations = [];
  const { send, storage } = harness(
    { session, savedWords: [prior], wordCache: { userId, words: [prior] } },
    async (path, options) => {
      if (options.method === 'PATCH') {
        const { deck } = JSON.parse(options.body);
        destinations.push(deck);
        return ok({ word: { ...prior, deck } });
      }
      return ok({ words: [], settings: {}, decks: [] });
    },
  );
  assert.equal((await send({ type: 'move-word', id: wordId, word: 'move', deck: 'Study' })).ok, true);
  await send({ type: 'list-words' });
  assert.deepEqual(destinations, ['Study']);
  assert.equal(storage.savedWords.length, 0);
});

const deletionConflict = (deletionId = revision) => ({
  ok: false,
  status: 409,
  json: async () => ({ error: 'Word was deleted. Save again to start a new review schedule.', deletionId }),
});

test('a deleted word requires explicit Inspector confirmation before a new schedule starts', async () => {
  const attempts = [];
  const { send, storage } = harness({ session }, async (path, options) => {
    if (path === '/api/words' && options.method === 'POST') {
      const batch = JSON.parse(options.body).words;
      attempts.push(batch);
      return batch[0].deletionId === revision ? ok({ saved: 1 }) : deletionConflict();
    }
    return ok({ words: [], settings: {}, decks: [] });
  });
  const result = await send({
    type: 'save-word',
    item: { word: 'memory', context: 'Learner draft', translation: 'trí nhớ', deck: 'Study', deletionId: revision },
  });
  assert.match(result.error, /deleted.*Inspect & Resolve/);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0][0].deletionId, undefined, 'normal saves cannot supply confirmation');
  assert.equal(storage.savedWords.length, 0);
  assert.equal(storage.pendingWordSaveClaims.length, 0);
  const [rejected] = (await send({ type: 'list-rejected-sync' })).items;
  assert.equal(rejected.item.context, 'Learner draft');
  assert.equal(rejected.item.deletionId, revision);
  assert.match(rejected.error, /new review schedule/);
  await send({ type: 'list-words' });
  assert.equal(attempts.length, 1);
  storage.session = { ...session, userId: 'other' };
  assert.equal((await send({ type: 'list-rejected-sync' })).items.length, 0);
  assert.match((await send({ type: 'retry-rejected-sync', id: rejected.id })).error, /Item not found/);
  storage.session = session;
  assert.equal((await send({ type: 'retry-rejected-sync', id: rejected.id, patch: { deletionId: wordId } })).ok, true);
  await send({ type: 'list-words' });
  assert.equal(attempts.length, 2);
  assert.equal(attempts[1][0].deletionId, revision);
  assert.equal(attempts[1][0].translation, 'trí nhớ');
  assert.equal(storage.savedWords.length, 0);
  assert.equal(storage.rejectedSyncItems.length, 0);
});

test('a batched remote deletion releases an uncertain claim, clears stale highlights and lets other saves through', async () => {
  const identity = ['en', 'memory', 'unknown', 'vi'].join('\u0000');
  const queued = { word: 'memory', savedAt: 5, deck: 'Study', context: 'Offline', ownerId: userId };
  const other = { ...queued, word: 'valid', savedAt: 6 };
  const writes = [];
  const { send, storage, highlights } = harness(
    {
      session,
      savedWords: [queued, other],
      wordCache: {
        userId,
        words: [{ ...queued, id: wordId }],
        terms: ['memory'],
        termsCachedAt: Date.now(),
        cachedAt: Date.now(),
      },
      pendingWordSaveClaims: [
        { ownerId: userId, identity },
        { ownerId: 'other', identity },
      ],
    },
    async (path, options) => {
      if (path === '/api/words' && options.method === 'POST') {
        const batch = JSON.parse(options.body).words;
        if (batch.length > 1)
          return {
            ok: false,
            status: 409,
            json: async () => ({ error: 'Batch contains deleted vocabulary. Retry entries individually.' }),
          };
        if (batch.some((item) => item.word === 'memory')) return deletionConflict();
        writes.push(batch[0].word);
        return ok({ saved: 1 });
      }
      if (path.startsWith('/api/words?')) throw new Error('Offline after save');
      return ok({ settings: {}, decks: [] });
    },
  );
  const result = await send({ type: 'list-words' });
  assert.deepEqual(writes, ['valid']);
  assert.ok(!result.words.some((item) => item.word === 'memory'));
  assert.ok(!(await highlights()).words.includes('memory'));
  assert.equal(storage.pendingWordSaveClaims.length, 1);
  assert.equal(storage.pendingWordSaveClaims[0].ownerId, 'other');
  assert.equal(storage.rejectedSyncItems[0].item.deletionId, revision);
  assert.equal(storage.savedWords.length, 0);
});

test('local homographs in the same account have independent review schedules', async () => {
  const noun = {
    ownerId: userId,
    word: 'record',
    lemma: 'record',
    partOfSpeech: 'noun',
    targetLanguage: 'vi',
    deck: 'My words',
    savedAt: 1,
  };
  const verb = { ...noun, partOfSpeech: 'verb' };
  const { send } = harness({ session, savedWords: [noun, verb] }, async () => {
    throw new Error('Offline');
  });
  const grade = { type: 'review-word', word: 'record', grade: 'good' };
  const nounGrade = await send({ ...grade, wordIdentity: 'en\u0000record\u0000noun\u0000vi' });
  assert.equal(nounGrade.srs.reps, 1);
  const listed = await send({ type: 'list-words' });
  assert.equal(listed.words.find((row) => row.partOfSpeech === 'noun').srs.reps, 1);
  assert.equal(listed.words.find((row) => row.partOfSpeech === 'verb').srs, undefined);
  assert.match((await send(grade)).error, /specific/);
  assert.equal((await send({ ...grade, wordIdentity: 'en\u0000record\u0000verb\u0000vi' })).srs.reps, 1);
});

test('caption snapshots share spelling requests, respect owner changes and reflect deletion and undo', async () => {
  let requests = 0;
  const { captionTerms, storage } = harness(
    {
      session,
      savedWords: [
        { word: 'local', ownerId: userId, translation: 'private' },
        { word: 'other', ownerId: userId, sourceLanguage: 'ja' },
        { word: 'guest', ownerId: null },
      ],
    },
    async (path) => {
      assert.equal(path, '/api/words?view=caption-terms&sourceLanguage=en&targetLanguage=vi');
      requests++;
      return ok({ groups: [['run', 'ran']] });
    },
  );
  const read = async () => JSON.parse(JSON.stringify(await captionTerms()));
  assert.ok((await captionTerms('https://example.org/')).error);
  const expected = { groups: [['run', 'ran'], ['local']] };
  assert.deepEqual(await Promise.all([read(), read()]), [expected, expected]);
  storage.pendingUndoDeletions = [
    { ownerId: userId, word: 'run', id: 'undo', wordId, revision, deadline: Date.now() + 5000 },
  ];
  assert.deepEqual(await read(), { groups: [['local']] });
  storage.pendingUndoDeletions = [];
  assert.deepEqual(await read(), expected);
  assert.equal(requests, 1);
  delete storage.session;
  assert.deepEqual(await read(), { groups: [['guest']] });
});
