import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const __dirname = import.meta.dirname;
const code = buildSync({
  entryPoints: [resolve(__dirname, '../src/features/vocabulary/rejected-sync.ts')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: 'chrome116',
}).outputFiles[0].text;
const learningCode = buildSync({
  entryPoints: [resolve(__dirname, '../src/features/vocabulary/sentences.ts')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: 'chrome116',
  define: { __VOCAMORI_API_ORIGIN__: '"https://vocamori.test"' },
}).outputFiles[0].text;

function harness(item, key) {
  const state: Record<string, any> = { session: { userId: 'reader' }, [key]: [item] };
  let nextId = 1;
  const chrome = {
    runtime: { id: 'test', getURL: (path) => `chrome-extension://test/${path}` },
    storage: {
      local: {
        get: async (keys) =>
          typeof keys === 'string' ? { [keys]: state[keys] } : Object.fromEntries(keys.map((key) => [key, state[key]])),
        set: async (values) => Object.assign(state, values),
      },
    },
  };
  class FixedDate extends Date {
    static now() {
      return 100000;
    }
  }
  const module = createModuleShim();
  runInNewContext(code, {
    module,
    exports: module.exports,
    chrome,
    URL,
    Date: FixedDate,
    crypto: { randomUUID: () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}` },
  });
  return { state, api: module.exports, sender: { id: 'test', url: 'chrome-extension://test/vocabulary.html' } };
}

const sentence = {
  ownerId: 'reader',
  sourceText: 'old',
  translatedText: 'old',
  sourceLanguage: 'en',
  targetLanguage: 'vi',
  sourceUrl: '',
  timestampMs: null,
  clientMutationId: '11111111-1111-4111-8111-111111111111',
  savedAt: 1,
};

test('duplicate rejection of the same queued sentence produces one Inspector record', async () => {
  const h = harness(sentence, 'pendingSentences');
  await Promise.all([
    h.api.quarantineRejected('sentence', 'reader', sentence, 'Invalid sentence'),
    h.api.quarantineRejected('sentence', 'reader', sentence, 'Invalid sentence'),
  ]);
  assert.equal(h.state.rejectedSyncItems.length, 1);
  assert.equal(h.state.pendingSentences.length, 0);
});

test('a stale sentence rejection cannot remove a repaired retry', async () => {
  const h = harness(sentence, 'pendingSentences');
  await h.api.quarantineRejected('sentence', 'reader', sentence, 'Invalid sentence');
  const id = h.state.rejectedSyncItems[0].id;
  await h.api.handleRejectedSync({ type: 'retry-rejected-sync', id, patch: { sourceText: 'repaired' } }, h.sender);
  await h.api.quarantineRejected('sentence', 'reader', sentence, 'Invalid sentence');
  assert.equal(h.state.pendingSentences.length, 1);
  assert.equal(h.state.pendingSentences[0].sourceText, 'repaired');
  assert.equal(h.state.rejectedSyncItems.length, 0);
});

test('a stale word rejection cannot remove a repaired retry created in the same millisecond', async () => {
  const word = {
    ownerId: 'reader',
    word: 'hello',
    context: '',
    url: 'chrome-extension://test/',
    deck: 'My words',
    savedAt: 100000,
  };
  const h = harness(word, 'savedWords');
  await h.api.quarantineRejected('word', 'reader', word, 'Invalid word');
  const id = h.state.rejectedSyncItems[0].id;
  await h.api.handleRejectedSync({ type: 'retry-rejected-sync', id, patch: { url: 'https://example.com/' } }, h.sender);
  await h.api.quarantineRejected('word', 'reader', word, 'Invalid word');
  assert.equal(h.state.savedWords.length, 1);
  assert.equal(h.state.savedWords[0].url, 'https://example.com/');
  assert.equal(typeof h.state.savedWords[0].queueMutationId, 'string');
  assert.equal(h.state.rejectedSyncItems.length, 0);
});

test('a stale rejection with a word mutation ID cannot quarantine its retried generation', async () => {
  const word = {
    ownerId: 'reader',
    word: 'hello',
    context: '',
    url: 'chrome-extension://test/',
    deck: 'My words',
    savedAt: 1,
    queueMutationId: '11111111-1111-4111-8111-111111111111',
  };
  const h = harness(word, 'savedWords');
  await h.api.quarantineRejected('word', 'reader', word, 'Invalid word');
  const id = h.state.rejectedSyncItems[0].id;
  await h.api.handleRejectedSync({ type: 'retry-rejected-sync', id, patch: { url: 'https://example.com/' } }, h.sender);
  assert.notEqual(h.state.savedWords[0].queueMutationId, word.queueMutationId);
  await h.api.quarantineRejected('word', 'reader', word, 'Invalid word');
  assert.equal(h.state.savedWords.length, 1);
  assert.equal(h.state.rejectedSyncItems.length, 0);
});

test('a stale word rejection cannot replace newer content with the same timestamp', async () => {
  const word = { ownerId: 'reader', word: 'hello', context: 'old', url: '', deck: 'My words', savedAt: 100000 };
  const h = harness(word, 'savedWords');
  h.state.savedWords = [{ ...word, context: 'new' }];
  await h.api.quarantineRejected('word', 'reader', word, 'Invalid word');
  assert.equal(h.state.savedWords[0].context, 'new');
  assert.equal((h.state.rejectedSyncItems || []).length, 0);
});

const readerSession = { userId: 'reader', accessToken: 'token', refreshToken: 'refresh', expiresAt: 1000000 };
const selection = { sourceText: 'New sentence', translatedText: 'Câu mới', sourceLanguage: 'en', targetLanguage: 'vi' };
const selectionSender = { tab: { url: 'https://example.com/lesson' } };

function sentenceHarness(state: Record<string, any>, fetch: typeof globalThis.fetch) {
  const area = {
    get: async (keys) =>
      typeof keys === 'string'
        ? { [keys]: state[keys] }
        : Array.isArray(keys)
          ? Object.fromEntries(keys.map((key) => [key, state[key]]))
          : Object.fromEntries(Object.entries(keys).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async (values) => Object.assign(state, values),
    remove: async () => {},
  };
  let nextId = 1;
  const module = createModuleShim();
  class FixedDate extends Date {
    static now() {
      return 100000;
    }
  }
  runInNewContext(learningCode, {
    module,
    exports: module.exports,
    Date: FixedDate,
    URL,
    AbortController,
    chrome: { storage: { local: area } },
    crypto: { randomUUID: () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}` },
    setTimeout: () => 0,
    clearTimeout: () => {},
    fetch,
  });
  return module.exports;
}

function backlog() {
  return Array.from({ length: 500 }, (_, index) => ({
    ...sentence,
    clientMutationId: `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`,
    ownerId: index === 0 ? 'reader' : 'another-reader',
  }));
}

test('a full sentence queue preserves every accepted save and rejects the new save', async () => {
  const pendingSentences = backlog();
  const state = { pendingSentences };
  const api = sentenceHarness(state, async () => assert.fail('Signed-out save must stay on the device'));

  await assert.rejects(api.saveSelectionSentence(selection, selectionSender), /sentence queue is full/i);
  assert.deepEqual(state.pendingSentences, pendingSentences);
});

test('a full sentence queue can sync and accept a new save after reconnection', async () => {
  const pendingSentences = backlog();
  const state = { pendingSentences, session: readerSession };
  const uploaded: string[] = [];
  const api = sentenceHarness(state, async (_input, init) => {
    uploaded.push(JSON.parse(String(init?.body)).sourceText);
    return Response.json({ sentence: { id: 'saved' } });
  });

  const result = await api.saveSelectionSentence(selection, selectionSender);
  assert.equal(result.pending, false);
  assert.deepEqual(uploaded, [sentence.sourceText, selection.sourceText]);
  assert.deepEqual(Array.from(state.pendingSentences), pendingSentences.slice(1));
});

test('a full sentence queue leaves a rejected sentence in the Inspector for later repair', async () => {
  const h = harness(sentence, 'pendingSentences');
  await h.api.quarantineRejected('sentence', 'reader', sentence, 'Invalid sentence');
  const id = h.state.rejectedSyncItems[0].id;
  const pendingSentences = backlog();
  h.state.pendingSentences = pendingSentences;

  await assert.rejects(
    h.api.handleRejectedSync({ type: 'retry-rejected-sync', id }, h.sender),
    /sentence queue is full/i,
  );
  assert.deepEqual(h.state.pendingSentences, pendingSentences);
  assert.equal(h.state.rejectedSyncItems[0].id, id);
});

test('a sentence rejected during its initial save is available for repair and reports failure', async () => {
  const state: Record<string, any> = { session: readerSession, pendingSentences: [] };
  const api = sentenceHarness(state, async () => Response.json({ error: 'Invalid sentence' }, { status: 400 }));

  await assert.rejects(api.saveSelectionSentence(selection, selectionSender), /inspect sync errors/i);
  assert.equal(state.pendingSentences.length, 0);
  assert.equal(state.rejectedSyncItems[0].ownerId, 'reader');
  assert.equal(state.rejectedSyncItems[0].item.sourceText, selection.sourceText);
});

test('a signed-out sentence stays with the account that began syncing it after interrupted upload', async () => {
  const state: Record<string, any> = { pendingSentences: [{ ...sentence, ownerId: null }], session: readerSession };
  const uploaded: string[] = [];
  const api = sentenceHarness(state, async (_input, init) => {
    uploaded.push((init?.headers as Record<string, string>).Authorization);
    if (uploaded.length === 1) throw new Error('Connection interrupted');
    return Response.json({ sentence: { id: 'saved' } });
  });

  await assert.rejects(api.syncPendingSentences(), /connection interrupted/i);
  assert.equal(state.pendingSentences[0].ownerId, 'reader');
  state.session = { ...readerSession, userId: 'another-reader', accessToken: 'other-token' };
  assert.equal(await api.syncPendingSentences(), 0);
  state.session = readerSession;
  assert.equal(await api.syncPendingSentences(), 1);
  assert.deepEqual(uploaded, ['Bearer token', 'Bearer token']);
  assert.equal(state.pendingSentences.length, 0);
});

test('concurrent sentence syncs quarantine one logical item once', async () => {
  const state: Record<string, any> = { session: readerSession, pendingSentences: [sentence] };
  let release: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const api = sentenceHarness(state, async () => {
    await gate;
    return Response.json({ error: 'Invalid sentence' }, { status: 400 });
  });
  const first = api.syncPendingSentences();
  const second = api.syncPendingSentences();
  await new Promise<void>((resolve) => setImmediate(resolve));
  release!();
  await Promise.all([first, second]);
  assert.equal(state.rejectedSyncItems.length, 1);
  assert.equal(state.pendingSentences.length, 0);
});
