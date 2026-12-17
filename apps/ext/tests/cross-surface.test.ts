import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const __dirname = import.meta.dirname;
const root = resolve(__dirname, '..');
const background = buildSync({
  stdin: {
    contents: 'import { startBackground } from "./src/background/index.ts"; startBackground();',
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'chrome116',
  define: { __VOCAMORI_API_ORIGIN__: '"https://vocamori.test"' },
}).outputFiles[0].text;

function setup(initial: Record<string, any> = {}, options: Record<string, any> = {}) {
  const state: Record<string, any> = { ...initial };
  const sync: Record<string, any> = {};
  const hooks: Record<string, any> = {};
  const areas = (source, area) => ({
    get: async (query) => {
      await hooks.beforeGet?.(area, query, state);
      return typeof query === 'string'
        ? { [query]: source[query] }
        : Array.isArray(query)
          ? Object.fromEntries(query.map((key) => [key, source[key]]))
          : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, source[key] ?? fallback]));
    },
    set: async (values) => {
      await hooks.beforeSet?.(area, values, state);
      Object.assign(source, values);
    },
    remove: async (key) => {
      for (const item of Array.isArray(key) ? key : [key]) delete source[item];
    },
  });
  let receive;
  let nextId = 1;
  let now = 100000;
  const tabs = [];
  class FakeDate extends Date {
    static now() {
      return now;
    }
  }
  const chrome = {
    runtime: {
      id: 'test',
      getURL: (path) => `chrome-extension://test/${path}`,
      onMessage: {
        addListener: (callback) => {
          receive = callback;
        },
      },
    },
    storage: { local: areas(state, 'local'), sync: areas(sync, 'sync') },
    tabs: {
      create: async () => ({ id: 88 }),
      update: async (id, props) => {
        tabs.push({ id, ...props });
        return { id };
      },
      query: (_query, callback) => callback([]),
      sendMessage: (_id, _message, callback) => callback?.({}),
    },
  };
  const restart = () =>
    runInNewContext(background, {
      chrome,
      URL,
      URLSearchParams,
      TextEncoder,
      Date: FakeDate,
      AbortController,
      crypto: { randomUUID: () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}` },
      setTimeout: () => 0,
      clearTimeout: () => {},
      fetch:
        options.fetch ||
        (async () => {
          throw new Error('Offline');
        }),
    });
  restart();
  const popup = { id: 'test', url: 'chrome-extension://test/vocabulary.html' };
  const youtube = {
    id: 'test',
    frameId: 0,
    url: 'https://www.youtube.com/watch?v=abcdefghijk',
    tab: { id: 12, url: 'https://www.youtube.com/watch?v=abcdefghijk' },
  };
  const studio = {
    id: 'test',
    frameId: 0,
    url: 'https://vocamori.test/learning/youtube/abcdefghijk',
    tab: { id: 88, url: 'https://vocamori.test/learning/youtube/abcdefghijk' },
  };
  return {
    state,
    sync,
    hooks,
    tabs,
    popup,
    youtube,
    studio,
    restart,
    advance: (ms) => {
      now += ms;
    },
    send: (
      message,
      sender: { id: string; url: string; tab?: { id: number; url?: string }; frameId?: number } = popup,
    ) => new Promise<any>((resolve) => receive(message, sender, resolve)),
  };
}

const session = {
  userId: 'reader',
  email: 'reader@example.test',
  accessToken: 'token',
  refreshToken: 'refresh',
  expiresAt: 1000000,
};
const wordId = '00000000-0000-4000-8000-000000000009';
const revision = '00000000-0000-4000-8000-000000000010';
const hello = { word: 'hello', sourceLanguage: 'en', targetLanguage: 'vi', lemma: 'hello', partOfSpeech: 'unknown' };

test('word candidates use authenticated form matches without guessing and retain exact offline matches', async () => {
  const secondId = '00000000-0000-4000-8000-000000000011';
  const words = [
    {
      ...hello,
      id: wordId,
      revision,
      word: 'run',
      lemma: 'run',
      partOfSpeech: 'verb',
      savedAt: 1,
      deck: 'My words',
      context: '',
    },
    {
      ...hello,
      id: secondId,
      revision,
      word: 'runner',
      lemma: 'runner',
      partOfSpeech: 'noun',
      savedAt: 2,
      deck: 'My words',
      context: '',
    },
  ];
  let online = true;
  const h = setup(
    { session },
    {
      fetch: async (url) => {
        if (!online) throw new Error('Offline');
        const parsed = new URL(String(url));
        if (parsed.pathname === '/api/words' && parsed.searchParams.get('view') === 'matches') {
          assert.equal(parsed.searchParams.get('term'), 'running');
          assert.equal(parsed.searchParams.get('targetLanguage'), 'vi');
          return { ok: true, json: async () => ({ ids: [wordId, secondId] }) };
        }
        if (parsed.pathname === '/api/words') return { ok: true, json: async () => ({ words }) };
        return { ok: true, json: async () => ({ decks: [] }) };
      },
    },
  );
  const found = await h.send({ type: 'list-word-deletion-candidates', word: 'running', targetLanguage: 'vi' });
  assert.equal(found.complete, true);
  assert.deepEqual(
    Array.from(found.items, (item: { id: string }) => item.id),
    [wordId, secondId],
  );
  assert.equal(found.items[0].deck, 'My words');
  online = false;
  const unavailable = await h.send({ type: 'list-word-deletion-candidates', word: 'running', targetLanguage: 'vi' });
  assert.equal(unavailable.complete, false);
  assert.equal(unavailable.items.length, 0);
  const exact = await h.send({ type: 'list-word-deletion-candidates', word: 'run', targetLanguage: 'vi' });
  assert.equal(exact.complete, false);
  assert.equal(exact.items[0].id, wordId);
});

test('caption transfer is bounded, tab-specific, owner-specific, and acknowledged', async () => {
  const h = setup({ session });
  const transfer = {
    videoId: 'abcdefghijk',
    language: 'en',
    positionMs: 12000,
    cues: [{ startMs: 1000, endMs: 3000, sourceText: 'Hello' }],
    truncated: false,
  };
  assert.equal((await h.send({ type: 'open-caption-studio', transfer }, h.youtube)).ok, true);
  const id = h.state.studioCaptionTransfers[0].id;
  assert.match(h.tabs[0].url, /\?t=12#lingora-transfer=/);
  assert.match(
    (
      await h.send(
        { type: 'read-studio-caption-transfer', id, userId: 'reader' },
        { ...h.studio, tab: { id: 89, url: h.studio.tab.url } },
      )
    ).error,
    /unavailable/,
  );
  assert.match(
    (await h.send({ type: 'read-studio-caption-transfer', id, userId: 'other' }, h.studio)).error,
    /Account changed/,
  );
  h.state.session = { ...session, userId: 'other' };
  assert.match(
    (await h.send({ type: 'read-studio-caption-transfer', id, userId: 'other' }, h.studio)).error,
    /unavailable/,
  );
  h.state.session = session;
  assert.equal(
    (await h.send({ type: 'read-studio-caption-transfer', id, userId: 'reader' }, h.studio)).transfer.cues[0]
      .sourceText,
    'Hello',
  );
  assert.equal((await h.send({ type: 'ack-studio-caption-transfer', id, userId: 'reader' }, h.studio)).ok, true);
  assert.equal(h.state.studioCaptionTransfers.length, 0);
  const bad = { ...transfer, cues: [{ startMs: 2, endMs: 1, sourceText: 'Bad' }] };
  assert.match((await h.send({ type: 'open-caption-studio', transfer: bad }, h.youtube)).error, /Invalid/);
});

test('anonymous caption handoff is claimed once and expires', async () => {
  const h = setup();
  const transfer = { videoId: 'abcdefghijk', language: 'en', positionMs: 0, cues: [], truncated: false };
  await h.send({ type: 'open-caption-studio', transfer }, h.youtube);
  const id = h.state.studioCaptionTransfers[0].id;
  h.state.session = session;
  assert.equal(
    (await h.send({ type: 'read-studio-caption-transfer', id, userId: 'reader' }, h.studio)).transfer.videoId,
    transfer.videoId,
  );
  h.state.session = { ...session, userId: 'other' };
  assert.match(
    (await h.send({ type: 'read-studio-caption-transfer', id, userId: 'other' }, h.studio)).error,
    /unavailable/,
  );
  h.state.session = session;
  h.advance(15 * 60 * 1000 + 1);
  assert.match(
    (await h.send({ type: 'read-studio-caption-transfer', id, userId: 'reader' }, h.studio)).error,
    /unavailable/,
  );
});

test('rejected sync inspection isolates owners and queues a repaired item atomically', async () => {
  const h = setup({
    session,
    rejectedSyncItems: [
      {
        kind: 'word',
        ownerId: 'reader',
        item: { word: 'bad', context: '', deck: 'My words', savedAt: 1, ownerId: 'reader' },
        error: 'Invalid word',
      },
      {
        kind: 'word',
        ownerId: 'other',
        item: { word: 'private', context: '', deck: 'My words', savedAt: 2, ownerId: 'other' },
        error: 'Invalid word',
      },
    ],
  });
  const listed = await h.send({ type: 'list-rejected-sync' });
  assert.equal(listed.items.length, 1);
  assert.equal(typeof listed.items[0].id, 'string');
  assert.match((await h.send({ type: 'list-rejected-sync' }, h.youtube)).error, /Popup only/);
  const retried = await h.send({ type: 'retry-rejected-sync', id: listed.items[0].id, patch: { word: 'repaired' } });
  assert.equal(retried.pending, true);
  assert.equal(h.state.savedWords[0].word, 'repaired');
  assert.equal(h.state.rejectedSyncItems.length, 1);
  assert.equal(h.state.rejectedSyncItems[0].ownerId, 'other');
});

test('word deletion is owner-scoped and can be undone until the deadline', async () => {
  const h = setup({
    session,
    savedWords: [{ word: 'hello', context: '', deck: 'My words', ownerId: 'reader', savedAt: 1 }],
  });
  const staged = await h.send({ type: 'stage-word-deletion', ...hello, savedAt: 1 });
  assert.equal(h.state.savedWords.length, 1, 'staging does not remove the source word');
  assert.equal((await h.send({ type: 'list-pending-undo' })).items.length, 1);
  h.state.session = { ...session, userId: 'other' };
  assert.match((await h.send({ type: 'cancel-word-deletion', operationId: staged.operation.id })).error, /ended/);
  h.state.session = session;
  assert.equal((await h.send({ type: 'cancel-word-deletion', operationId: staged.operation.id })).ok, true);
  assert.equal(h.state.savedWords.length, 1);
  const again = await h.send({ type: 'stage-word-deletion', ...hello, savedAt: 1 });
  h.advance(5000);
  assert.match((await h.send({ type: 'cancel-word-deletion', operationId: again.operation.id })).error, /ended/);
});

test('expired undo survives a worker restart and becomes an owner-scoped offline deletion', async () => {
  const h = setup({
    session,
    savedWords: [{ word: 'hello', context: '', deck: 'My words', targetLanguage: 'vi', ownerId: 'reader', savedAt: 1 }],
  });
  await h.send({ type: 'stage-word-deletion', ...hello, id: wordId, revision, savedAt: 1 });
  h.advance(5001);
  h.state.session = { ...session, userId: 'other' };
  h.restart();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(h.state.savedWords.length, 1, 'another account cannot flush the deletion');
  assert.equal(h.state.pendingUndoDeletions.length, 1);
  h.state.session = session;
  h.restart();
  for (let i = 0; i < 30 && h.state.pendingUndoDeletions.length; i++)
    await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(h.state.pendingUndoDeletions.length, 0);
  assert.equal(h.state.savedWords.length, 0);
  assert.equal(h.state.pendingDeletions[0].ownerId, 'reader');
  assert.equal(h.state.pendingDeletions[0].targetLanguage, 'vi');
});

test('saving the same word before the deadline cancels its staged deletion', async () => {
  const h = setup({ session });
  await h.send({ type: 'stage-word-deletion', ...hello, id: wordId, revision });
  const saved = await h.send({
    type: 'save-word',
    item: { word: 'hello', context: 'hello there', deck: 'My words', targetLanguage: 'vi' },
  });
  assert.equal(saved.pending, true);
  assert.equal(h.state.pendingUndoDeletions.length, 0);
  assert.equal(h.state.savedWords[0].word, 'hello');
});

test("Deck picker rejects forged senders and does not reuse another account's cache", async () => {
  const h = setup({ session, saveDeckCache: { ownerId: 'other', decks: ['Private deck'], updatedAt: 100000 } });
  const listed = await h.send({ type: 'list-save-decks' });
  assert.deepEqual(Array.from(listed.decks), ['My words']);
  assert.match(
    (await h.send({ type: 'list-save-decks' }, { ...h.youtube, id: 'other-extension' })).error,
    /Unsupported/,
  );
  assert.match((await h.send({ type: 'select-save-deck', deck: 'Private deck' })).error, /Invalid deck/);
});

test('saving another sense does not cancel a staged deletion', async () => {
  const h = setup({ session });
  await h.send({
    type: 'stage-word-deletion',
    id: wordId,
    revision,
    word: 'run',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    lemma: 'run',
    partOfSpeech: 'noun',
  });
  await h.send({
    type: 'save-word',
    item: {
      word: 'run',
      context: '',
      deck: 'My words',
      sourceLanguage: 'en',
      targetLanguage: 'vi',
      lemma: 'run',
      partOfSpeech: 'verb',
    },
  });
  assert.equal(h.state.pendingUndoDeletions.length, 1, 'saving a distinct lexeme must not undo the first deletion');
});

test("Inspector repairs a rejected word's invalid source URL", async () => {
  const h = setup({
    session,
    rejectedSyncItems: [
      {
        kind: 'word',
        ownerId: 'reader',
        error: 'Invalid word',
        item: {
          word: 'hello',
          context: '',
          deck: 'My words',
          url: 'chrome-extension://test/popup.html',
          savedAt: 1,
          ownerId: 'reader',
        },
      },
    ],
  });
  const listed = await h.send({ type: 'list-rejected-sync' });
  const result = await h.send({
    type: 'retry-rejected-sync',
    id: listed.items[0].id,
    patch: { url: 'https://example.com/' },
  });
  assert.equal(result.pending, true);
  assert.equal(h.state.savedWords[0].url, 'https://example.com/');
});

test('expired deletion remains with its owner if the account switches during the flush', async () => {
  const h = setup({
    session,
    savedWords: [
      { word: 'hello', context: '', deck: 'My words', targetLanguage: 'vi', ownerId: 'reader', savedAt: 1 },
      { word: 'hello', context: '', deck: 'My words', targetLanguage: 'vi', ownerId: 'other', savedAt: 2 },
    ],
  });
  await h.send({ type: 'stage-word-deletion', ...hello, id: wordId, revision, savedAt: 1 });
  h.advance(5001);
  let switched = false;
  h.hooks.beforeGet = (area, query) => {
    if (
      area === 'local' &&
      Array.isArray(query) &&
      query.includes('session') &&
      query.includes('savedWords') &&
      query.includes('pendingDeletions') &&
      !query.includes('pendingWordEdits')
    ) {
      switched = true;
      h.hooks.beforeGet = null;
      h.state.session = { ...session, userId: 'other' };
    }
  };
  await h.send({ type: 'auth-state' });
  for (let i = 0; i < 20; i++) await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(switched, true, "the account switch must occur during the deletion's queue read");
  assert.equal(h.state.savedWords.length, 2);
  assert.equal(h.state.pendingUndoDeletions.length, 1);
  assert.equal((h.state.pendingDeletions || []).length, 0);
});

test('staging rolls back on an account switch and rejects a stale candidate owner', async () => {
  const h = setup({ session });
  h.hooks.beforeSet = (area, values) => {
    if (area === 'local' && values.pendingUndoDeletions?.length) {
      h.hooks.beforeSet = null;
      h.state.session = { ...session, userId: 'other' };
    }
  };
  const result = await h.send({
    type: 'stage-word-deletion',
    ...hello,
    id: wordId,
    revision,
    expectedOwnerId: 'reader',
  });
  assert.match(result.error, /Account changed/);
  assert.equal(h.state.pendingUndoDeletions.length, 0);
  assert.match(
    (await h.send({ type: 'stage-word-deletion', ...hello, id: wordId, revision, expectedOwnerId: 'reader' })).error,
    /Account changed/,
  );
});

test('staged local deletion preserves other senses and a same-time replacement', async () => {
  const noun = {
    ...hello,
    word: 'run',
    lemma: 'run',
    partOfSpeech: 'noun',
    context: '',
    url: '',
    deck: 'My words',
    ownerId: 'reader',
    savedAt: 1,
    queueMutationId: 'noun-old',
  };
  const verb = { ...noun, partOfSpeech: 'verb', queueMutationId: 'verb' };
  const h = setup({ session, savedWords: [noun, verb] });
  const staged = await h.send({ type: 'stage-word-deletion', ...noun });
  assert.ok(staged.operation);
  h.state.savedWords[0] = { ...noun, queueMutationId: 'noun-new' };
  h.advance(5001);
  h.restart();
  for (let i = 0; i < 30 && h.state.pendingUndoDeletions.length; i++)
    await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(Array.from(h.state.savedWords, (item: { queueMutationId: string }) => item.queueMutationId).sort(), [
    'noun-new',
    'verb',
  ]);
  assert.equal((h.state.pendingDeletions || []).length, 0);
});

test('a staged queued word is not synced while Undo is pending', async () => {
  const queued = {
    ...hello,
    context: '',
    url: 'https://example.com',
    deck: 'My words',
    ownerId: 'reader',
    savedAt: 1,
    queueMutationId: 'queue-1',
  };
  let posts = 0;
  const h = setup(
    { session, savedWords: [queued] },
    {
      fetch: async (url, options) => {
        if (url.endsWith('/api/words') && options.method === 'POST') posts++;
        return {
          ok: true,
          status: 200,
          json: async () =>
            url.includes('/api/words?') ? { words: [], nextOffset: null } : { settings: {}, decks: [] },
        };
      },
    },
  );
  assert.ok((await h.send({ type: 'stage-word-deletion', ...queued })).operation);
  await h.send({ type: 'list-words' });
  assert.equal(posts, 0);
  assert.equal(h.state.savedWords.length, 1);
});

test('cannot stage a queued word while its save is already in flight', async () => {
  const queued = {
    ...hello,
    context: '',
    url: 'https://example.com',
    deck: 'My words',
    ownerId: 'reader',
    savedAt: 1,
    queueMutationId: 'queue-1',
  };
  let release, reached;
  const paused = new Promise<any>((resolve) => {
    reached = resolve;
  });
  const gate = new Promise<any>((resolve) => {
    release = resolve;
  });
  const h = setup(
    { session, savedWords: [queued] },
    {
      fetch: async (url, options) => {
        if (url.endsWith('/api/words') && options.method === 'POST') {
          reached();
          await gate;
          return { ok: true, status: 200, json: async () => ({ saved: 1 }) };
        }
        return {
          ok: true,
          status: 200,
          json: async () =>
            url.includes('/api/words?') ? { words: [], nextOffset: null } : { settings: {}, decks: [] },
        };
      },
    },
  );
  const list = h.send({ type: 'list-words' });
  await paused;
  assert.match((await h.send({ type: 'stage-word-deletion', ...queued })).error, /syncing/);
  release();
  await list;
  assert.equal(h.state.savedWords.length, 0);
});

test('cannot stage a remote word while a direct save of that identity is in flight', async () => {
  let release, reached;
  const paused = new Promise<any>((resolve) => {
    reached = resolve;
  });
  const gate = new Promise<any>((resolve) => {
    release = resolve;
  });
  const h = setup(
    { session },
    {
      fetch: async (url, options) => {
        if (url.endsWith('/api/words') && options.method === 'POST') {
          reached();
          await gate;
          return { ok: true, status: 200, json: async () => ({ saved: 1 }) };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      },
    },
  );
  const saving = h.send({ type: 'save-word', item: { ...hello, context: '', deck: 'My words' } });
  await paused;
  assert.match((await h.send({ type: 'stage-word-deletion', ...hello, id: wordId, revision })).error, /syncing/);
  release();
  assert.equal((await saving).saved, true);
});

test('uncertain word save survives worker restart and must reconcile before deletion', async () => {
  let reached,
    release,
    posts = 0;
  const paused = new Promise<any>((resolve) => {
    reached = resolve;
  });
  const gate = new Promise<any>((resolve) => {
    release = resolve;
  });
  const h = setup(
    { session },
    {
      fetch: async (url, options) => {
        if (url.endsWith('/api/words') && options.method === 'POST') {
          if (++posts === 1) {
            reached();
            await gate;
          }
          return { ok: true, status: 200, json: async () => ({ saved: 1 }) };
        }
        return {
          ok: true,
          status: 200,
          json: async () =>
            url.includes('/api/words?') ? { words: [], nextOffset: null } : { settings: {}, decks: [] },
        };
      },
    },
  );
  const oldSave = h.send({ type: 'save-word', item: { ...hello, context: '', deck: 'My words' } });
  await paused;
  assert.equal(h.state.savedWords.length, 1);
  assert.equal(h.state.pendingWordSaveClaims.length, 1);
  const queued = h.state.savedWords[0];
  h.restart();
  assert.match((await h.send({ type: 'stage-word-deletion', ...queued })).error, /syncing/);
  await h.send({ type: 'list-words' });
  assert.equal(posts, 2);
  assert.equal(h.state.pendingWordSaveClaims.length, 0);
  assert.equal(h.state.savedWords.length, 0);
  assert.match((await h.send({ type: 'stage-word-deletion', ...queued })).error, /Refresh/);
  release();
  await oldSave;
});

test('a first-attempt HTTP 400 clears its save claim but an earlier uncertain POST remains guarded', async () => {
  const fetch = async (url, options) =>
    options.method === 'POST' && url.endsWith('/api/words')
      ? { ok: false, status: 400, json: async () => ({ error: 'Invalid word' }) }
      : {
          ok: true,
          status: 200,
          json: async () =>
            url.includes('/api/words?') ? { words: [], nextOffset: null } : { settings: {}, decks: [] },
        };
  const first = setup({ session }, { fetch });
  assert.match(
    (await first.send({ type: 'save-word', item: { ...hello, context: '', deck: 'My words' } })).error,
    /Inspect sync errors/,
  );
  assert.equal(first.state.rejectedSyncItems.length, 1);
  assert.equal(first.state.pendingWordSaveClaims.length, 0);

  const identity = ['en', 'hello', 'unknown', 'vi'].join('\u0000');
  const queued = { ...hello, context: '', deck: 'My words', ownerId: 'reader', savedAt: 1, queueMutationId: 'old' };
  const uncertain = setup(
    { session, savedWords: [queued], pendingWordSaveClaims: [{ ownerId: 'reader', identity }] },
    { fetch },
  );
  await uncertain.send({ type: 'list-words' });
  assert.equal(uncertain.state.rejectedSyncItems.length, 1);
  assert.equal(uncertain.state.pendingWordSaveClaims.length, 1);
  assert.match(
    (await uncertain.send({ type: 'stage-word-deletion', ...hello, id: wordId, revision })).error,
    /syncing/,
  );
});

test('conditional deletion conflict restores the cached word and reports only to its owner', async () => {
  const requests = [];
  const cached = { ...hello, id: wordId, revision, context: '', url: '', deck: 'My words', savedAt: 1 };
  const h = setup(
    { session, wordCache: { userId: 'reader', words: [cached], cachedAt: 1 } },
    {
      fetch: async (url, options) => {
        requests.push({ url, method: options.method });
        return { ok: false, status: 409, json: async () => ({ error: 'Word changed' }) };
      },
    },
  );
  assert.ok((await h.send({ type: 'stage-word-deletion', ...cached })).operation);
  h.advance(5001);
  h.restart();
  for (let i = 0; i < 100 && !h.state.undoDeletionNotices?.length; i++)
    await new Promise<void>((resolve) => setImmediate(resolve));
  assert.ok(requests.some((entry) => entry.method === 'DELETE' && entry.url.includes(`revision=${revision}`)));
  assert.equal((h.state.pendingDeletions || []).length, 0);
  assert.equal(h.state.wordCache.words[0].id, wordId);
  assert.match((await h.send({ type: 'list-pending-undo' })).notices[0].message, /changed/);
  h.state.session = { ...session, userId: 'other' };
  assert.equal((await h.send({ type: 'list-pending-undo' })).notices.length, 0);
});

test('legacy remote deletion without revision never makes a blind DELETE', async () => {
  let deletes = 0;
  const h = setup(
    { session, pendingUndoDeletions: [{ id: 'legacy', ownerId: 'reader', word: 'hello', wordId, deadline: 1 }] },
    {
      fetch: async (_url, options) => {
        if (options.method === 'DELETE') deletes++;
        throw new Error('Offline');
      },
    },
  );
  for (let i = 0; i < 30 && !h.state.undoDeletionNotices?.length; i++)
    await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(deletes, 0);
  assert.equal(h.state.pendingUndoDeletions.length, 0);
  assert.match((await h.send({ type: 'list-pending-undo' })).notices[0].message, /could not be verified/);
});

test('Deck list refreshes online even when its owner cache is fresh', async () => {
  const h = setup(
    { session, saveDeckCache: { ownerId: 'reader', decks: ['Old deck'], updatedAt: 100000 } },
    {
      fetch: async (url) => ({
        ok: true,
        json: async () => (url.endsWith('/api/decks') ? { decks: [{ name: 'New deck' }] } : {}),
      }),
    },
  );
  const result = await h.send({ type: 'list-save-decks' });
  assert.deepEqual(Array.from(result.decks), ['My words', 'New deck']);
});

test('Deck selection does not sync to the next account during a switch', async () => {
  const requests = [];
  const h = setup(
    { session, saveDeckCache: { ownerId: 'reader', decks: ['Deck A'], updatedAt: 100000 } },
    {
      fetch: async (url, options) => {
        requests.push({ url, body: options.body });
        return {
          ok: true,
          json: async () => (url.endsWith('/api/decks') ? { decks: [{ name: 'Deck A' }] } : { settings: {} }),
        };
      },
    },
  );
  h.hooks.beforeSet = (area, values) => {
    if (area === 'sync' && values.activeDeck === 'Deck A') {
      h.hooks.beforeSet = null;
      h.state.session = { ...session, userId: 'other' };
    }
  };
  const result = await h.send({ type: 'select-save-deck', deck: 'Deck A' });
  assert.match(result.error || '', /Account changed/);
  assert.equal(requests.filter((request) => request.url.endsWith('/api/preferences')).length, 0);
});

test('a stale Deck selection and save are rejected for the new account', async () => {
  const h = setup({ session });
  const { ownerId } = await h.send({ type: 'list-save-decks' });
  h.state.session = { ...session, userId: 'other' };
  const selected = await h.send({ type: 'select-save-deck', deck: 'My words', expectedOwnerId: ownerId });
  const saved = await h.send(
    { type: 'save-word', expectedOwnerId: ownerId, item: { word: 'hello', context: '' } },
    h.youtube,
  );
  assert.match(selected.error, /Account changed/);
  assert.match(saved.error, /Account changed/);
  assert.equal(h.sync.activeDeck, undefined);
  assert.equal(h.state.savedWords, undefined);
});

test('retrying a rejected edit preserves a concurrent new offline edit', async () => {
  const id = '00000000-0000-4000-8000-000000000009';
  const h = setup({
    session,
    rejectedSyncItems: [
      {
        kind: 'edit',
        ownerId: 'reader',
        error: 'Invalid word update',
        item: {
          id,
          word: 'hello',
          context: 'old',
          translation: 'old',
          ownerId: 'reader',
          mutationId: 'old',
          editedAt: 1,
        },
      },
    ],
  });
  const listed = await h.send({ type: 'list-rejected-sync' });
  let release, reached;
  const paused = new Promise<any>((resolve) => {
    reached = resolve;
  });
  const gate = new Promise<any>((resolve) => {
    release = resolve;
  });
  h.hooks.beforeSet = async (area, values) => {
    if (area === 'local' && values.pendingWordEdits && values.rejectedSyncItems) {
      h.hooks.beforeSet = null;
      reached();
      await gate;
    }
  };
  const retry = h.send({ type: 'retry-rejected-sync', id: listed.items[0].id, patch: { context: 'repaired' } });
  await paused;
  const update = h.send({ type: 'update-word', id, word: 'hello', context: 'new edit', translation: 'new' });
  await new Promise<void>((resolve) => setImmediate(resolve));
  release();
  await Promise.all([retry, update]);
  assert.deepEqual(Array.from(h.state.pendingWordEdits, (item: { context: string }) => item.context).sort(), [
    'new edit',
    'repaired',
  ]);
});

test('moving a remote word keeps its new revision for deletion and rejects permanent errors', async () => {
  const nextRevision = '00000000-0000-4000-8000-000000000011';
  const cached = { ...hello, id: wordId, revision, context: '', url: '', deck: 'My words', savedAt: 1 };
  let status = 200;
  const h = setup(
    { session, wordCache: { userId: 'reader', words: [cached], cachedAt: 1 } },
    {
      fetch: async (_url, options) => ({
        ok: status === 200,
        status,
        json: async () =>
          status === 200
            ? { ok: true, word: { ...cached, deck: 'Travel', revision: nextRevision } }
            : { error: 'Word not found' },
      }),
    },
  );
  assert.equal((await h.send({ type: 'move-word', ...cached, deck: 'Travel', expectedOwnerId: 'reader' })).ok, true);
  assert.equal(h.state.wordCache.words[0].revision, nextRevision);
  assert.equal(h.state.wordCache.words[0].deck, 'Travel');
  const staged = await h.send({
    type: 'stage-word-deletion',
    ...h.state.wordCache.words[0],
    expectedOwnerId: 'reader',
  });
  assert.equal(staged.operation.revision, nextRevision);
  status = 404;
  const failed = await h.send({ type: 'move-word', ...cached, deck: 'Other', expectedOwnerId: 'reader' });
  assert.match(failed.error, /Word not found/);
  assert.equal((h.state.savedWords || []).length, 0);
});

test("moving a remote word offline queues only the owning user's cached record", async () => {
  const cached = { ...hello, id: wordId, revision, context: '', url: '', deck: 'My words', savedAt: 1 };
  const h = setup({ session, wordCache: { userId: 'reader', words: [cached], cachedAt: 1 } });
  assert.equal((await h.send({ type: 'move-word', ...cached, deck: 'Travel', expectedOwnerId: 'reader' })).ok, true);
  assert.equal(h.state.savedWords[0].deck, 'Travel');
  assert.equal(h.state.savedWords[0].ownerId, 'reader');
  assert.equal(h.state.wordCache.words[0].revision, revision);
});

test('offline move preserves newer pending edits instead of replacing them with stale cache', async () => {
  const cached = { ...hello, id: wordId, revision, context: 'old', url: '', deck: 'My words', savedAt: 1 };
  const pending = {
    ...cached,
    context: 'new offline context',
    translation: 'new translation',
    ownerId: 'reader',
    savedAt: 2,
  };
  const h = setup({
    session,
    savedWords: [pending],
    pendingWordEdits: [
      {
        mutationId: 'edit-1',
        id: wordId,
        word: 'hello',
        ownerId: 'reader',
        editedAt: 3,
        context: 'latest edit',
        translation: 'latest translation',
      },
    ],
    wordCache: { userId: 'reader', words: [cached], cachedAt: 1 },
  });
  assert.equal((await h.send({ type: 'move-word', ...cached, deck: 'Travel', expectedOwnerId: 'reader' })).ok, true);
  assert.equal(h.state.savedWords.length, 1);
  assert.equal(h.state.savedWords[0].deck, 'Travel');
  assert.equal(h.state.savedWords[0].context, 'latest edit');
  assert.equal(h.state.savedWords[0].translation, 'latest translation');
});

test('Undo is shown only at the deletion origin after worker restart, ignoring a forged surface', async () => {
  const h = setup({
    session,
    savedWords: [{ word: 'hello', context: '', deck: 'My words', ownerId: 'reader', savedAt: 1 }],
  });
  const popup = { id: 'test', url: 'chrome-extension://test/popup.html' };
  const surfaces = [h.youtube, h.studio, h.popup, popup];
  for (const origin of surfaces) {
    const staged = await h.send({ type: 'stage-word-deletion', ...hello, savedAt: 1, surface: 'panel' }, origin);
    assert.ok(staged.operation?.id, staged.error);
    h.restart();
    for (const surface of surfaces) {
      const queue = await h.send({ type: 'list-pending-undo' }, surface);
      assert.equal(queue.items.length, surface === origin ? 1 : 0);
    }
    assert.equal((await h.send({ type: 'cancel-word-deletion', operationId: staged.operation.id }, origin)).ok, true);
    assert.equal(h.state.savedWords.length, 1);
    assert.equal((await h.send({ type: 'list-pending-undo' }, origin)).items.length, 0);
  }
});
