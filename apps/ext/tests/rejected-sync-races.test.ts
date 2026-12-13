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
  define: { __LINGORA_API_ORIGIN__: '"https://lingora.test"' },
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

test('concurrent sentence syncs quarantine one logical item once', async () => {
  const state: Record<string, any> = {
    session: { userId: 'reader', accessToken: 'token', refreshToken: 'refresh', expiresAt: 1000000 },
    pendingSentences: [sentence],
  };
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
  let release,
    nextId = 1;
  const gate = new Promise<any>((resolve) => {
    release = resolve;
  });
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
    fetch: async () => {
      await gate;
      return { ok: false, status: 400, json: async () => ({ error: 'Invalid sentence' }) };
    },
  });
  const first = module.exports.syncPendingSentences();
  const second = module.exports.syncPendingSentences();
  await new Promise<void>((resolve) => setImmediate(resolve));
  release();
  await Promise.all([first, second]);
  assert.equal(state.rejectedSyncItems.length, 1);
  assert.equal(state.pendingSentences.length, 0);
});
