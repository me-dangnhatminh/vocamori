import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const __dirname = import.meta.dirname;
const source = buildSync({
  entryPoints: [resolve(__dirname, '../src/features/preferences/background.ts')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  define: { __VOCAMORI_API_ORIGIN__: '"https://vocamori.test"' },
}).outputFiles[0].text;

test('Web recall settings do not consume Chrome sync item quota', async () => {
  const local: Record<string, any> = {
      session: { userId: 'a', accessToken: 'token', refreshToken: 'refresh', expiresAt: 9999999999 },
    },
    sync: Record<string, unknown> = {};
  const area = (state) => ({
    get: async (query) =>
      typeof query === 'string'
        ? { [query]: state[query] }
        : Array.isArray(query)
          ? Object.fromEntries(query.map((key) => [key, state[key]]))
          : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async (values) => {
      Object.assign(state, values);
    },
    remove: async (key) => {
      delete state[key];
    },
  });
  const shim = createModuleShim();
  const settings = {
    targetLanguage: 'vi',
    recallSettings: {
      'My words': { order: 'priority', scope: 'dueNew', mode: 'flashcard', limit: 10, direction: 'envi' },
    },
  };
  runInNewContext(source, {
    module: shim,
    exports: shim.exports,
    chrome: { storage: { local: area(local), sync: area(sync) } },
    fetch: async () => ({ ok: true, json: async () => ({ settings }) }),
    URL,
    Date,
    AbortController,
    setTimeout,
    clearTimeout,
  });
  await shim.exports.syncPreferences();
  assert.equal(sync.targetLanguage, 'vi');
  assert.equal(sync.recallSettings, undefined);
  assert.ok(local.preferencesCache.settings.recallSettings);
});

test('an anonymous preference queued before sign-in cannot be claimed by the next account', async () => {
  const makeSession = (userId) => ({ userId, accessToken: userId, refreshToken: 'refresh', expiresAt: 9999999999 });
  const local: Record<string, any> = { session: makeSession('a') },
    sync = {},
    requests = [];
  const area = (state) => ({
    get: async (query) =>
      typeof query === 'string'
        ? { [query]: state[query] }
        : Array.isArray(query)
          ? Object.fromEntries(query.map((key) => [key, state[key]]))
          : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async (values) => {
      Object.assign(state, values);
    },
    remove: async (key) => {
      delete state[key];
    },
  });
  const chrome = { storage: { local: area(local), sync: area(sync) } };
  let release;
  const fetch = async (url, options) => {
    requests.push({ owner: options.headers.Authorization, method: options.method, body: options.body });
    if (requests.length === 1)
      await new Promise<any>((resolve) => {
        release = resolve;
      });
    return { ok: true, json: async () => ({ settings: {} }) };
  };
  const shim = createModuleShim();
  runInNewContext(source, {
    module: shim,
    exports: shim.exports,
    chrome,
    fetch,
    URL,
    Date,
    AbortController,
    setTimeout,
    clearTimeout,
  });
  const first = shim.exports.syncPreferences().catch((error) => error.message);
  while (!release) await new Promise<void>((resolve) => setImmediate(resolve));
  delete local.session;
  const anonymous = shim.exports.syncPreferences({ activeDeck: 'anonymous deck' }).catch((error) => error.message);
  // Let syncPreferences capture the anonymous owner before account B signs in.
  await new Promise<void>((resolve) => setImmediate(resolve));
  local.session = makeSession('b');
  release();
  assert.equal(await first, 'Account changed');
  assert.equal(await anonymous, 'Account changed');
  await shim.exports.syncPreferences();
  assert.equal(local.pendingPreferences?.activeDeck, undefined);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].owner, 'Bearer b');
  assert.equal(requests[1].method, undefined, 'B must fetch settings without PATCHing the stale anonymous change');
});

test('a queued operation for another account cannot claim anonymous legacy preferences', async () => {
  const makeSession = (userId) => ({ userId, accessToken: userId, refreshToken: 'refresh', expiresAt: 9999999999 });
  const local: Record<string, any> = { session: makeSession('blocker') },
    sync = {},
    requests = [];
  const area = (state) => ({
    get: async (query) =>
      typeof query === 'string'
        ? { [query]: state[query] }
        : Array.isArray(query)
          ? Object.fromEntries(query.map((key) => [key, state[key]]))
          : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async (values) => {
      Object.assign(state, values);
    },
    remove: async (key) => {
      delete state[key];
    },
  });
  let release;
  const fetch = async (_url, options) => {
    requests.push(options);
    if (requests.length === 1)
      await new Promise<any>((resolve) => {
        release = resolve;
      });
    return { ok: true, json: async () => ({ settings: {} }) };
  };
  const shim = createModuleShim();
  runInNewContext(source, {
    module: shim,
    exports: shim.exports,
    chrome: { storage: { local: area(local), sync: area(sync) } },
    fetch,
    URL,
    Date,
    AbortController,
    setTimeout,
    clearTimeout,
  });
  const first = shim.exports.syncPreferences().catch((error) => error.message);
  while (!release) await new Promise<void>((resolve) => setImmediate(resolve));
  local.session = makeSession('a');
  local.pendingPreferences = { activeDeck: 'local deck' };
  const stale = shim.exports.syncPreferences({ targetLanguage: 'ja' }).catch((error) => error.message);
  await new Promise<void>((resolve) => setImmediate(resolve));
  local.session = makeSession('b');
  release();
  assert.equal(await first, 'Account changed');
  assert.equal(await stale, 'Account changed');
  assert.equal(local.pendingPreferences.activeDeck, 'local deck');
  assert.equal(local.pendingPreferencesByOwner, undefined, 'A must not claim legacy preferences after B signs in');
  assert.equal(requests.length, 1);
});

test('sign-in waits for an in-progress anonymous preference write', async () => {
  const combined = buildSync({
    stdin: {
      contents:
        'export {syncPreferences} from "./src/features/preferences/background.ts"; export {createAuthService} from "./src/features/auth/background.ts";',
      resolveDir: resolve(__dirname, '..'),
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'browser',
    define: { __VOCAMORI_API_ORIGIN__: '"https://vocamori.test"' },
  }).outputFiles[0].text;
  const local: Record<string, any> = {},
    sync = {},
    writes = [];
  const session = { userId: 'b', accessToken: 'token', refreshToken: 'refresh', expiresAt: 9999999999 };
  let releaseWrite;
  const area = (state, name) => ({
    get: async (query) =>
      typeof query === 'string'
        ? { [query]: state[query] }
        : Array.isArray(query)
          ? Object.fromEntries(query.map((key) => [key, state[key]]))
          : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async (values) => {
      if (name === 'local' && values.pendingPreferences?.activeDeck)
        await new Promise<any>((resolve) => {
          releaseWrite = resolve;
        });
      Object.assign(state, values);
      if (name === 'local') writes.push(Object.keys(values));
    },
    remove: async (key) => {
      for (const item of Array.isArray(key) ? key : [key]) delete state[item];
    },
  });
  const chrome = { storage: { local: area(local, 'local'), sync: area(sync, 'sync') } };
  const shim = createModuleShim();
  const fetch = async () => ({ ok: true, json: async () => ({ session }) });
  runInNewContext(combined, {
    module: shim,
    exports: shim.exports,
    chrome,
    fetch,
    URL,
    Date,
    AbortController,
    setTimeout,
    clearTimeout,
  });
  const auth = shim.exports.createAuthService({
    syncPending: async () => {},
    syncPendingSentences: async () => {},
    syncPreferences: async () => {},
    fetchAllWordsFromApi: async () => [],
    broadcastHighlights: async () => {},
  });
  const anonymous = shim.exports.syncPreferences({ activeDeck: 'local deck' }).catch((error) => error.message);
  while (!releaseWrite) await new Promise<void>((resolve) => setImmediate(resolve));
  const signIn = auth.handle({ type: 'sign-in', email: 'reader@example.test', password: 'password' });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(local.session, undefined, 'sign-in must not cross the pending owner check and write');
  releaseWrite();
  assert.equal(await anonymous, 'Sign in to sync settings');
  await signIn;
  assert.equal(local.session.userId, 'b');
  assert.ok(
    writes.findIndex((keys) => keys.includes('pendingPreferences')) <
      writes.findIndex((keys) => keys.includes('session')),
  );
});

test('invalid preference writes leave both the queued patch and Chrome settings unchanged', async () => {
  const local: Record<string, any> = {
    session: { userId: 'a', accessToken: 'token', refreshToken: 'refresh', expiresAt: 9999999999 },
    pendingPreferencesByOwner: { a: { targetLanguage: 'ja' } },
  };
  let storageWrites = 0;
  let requests = 0;
  const shim = createModuleShim();
  runInNewContext(source, {
    module: shim,
    exports: shim.exports,
    URL,
    Date,
    AbortController,
    setTimeout,
    clearTimeout,
    chrome: {
      storage: {
        local: {
          get: async () => local,
          set: async () => {
            storageWrites++;
          },
        },
      },
    },
    fetch: async () => {
      requests++;
    },
  });
  await assert.rejects(shim.exports.syncPreferences({ targetLanguage: 'vi', subtitleSpeed: 3 }), /Invalid preferences/);
  await assert.rejects(shim.exports.handlePreferenceSync({ patch: 'invalid' }, 'panel'), /Invalid preferences/);
  await assert.rejects(
    shim.exports.handlePreferenceSync({ patch: { activeDeck: 'Other' } }, 'web'),
    /Unsupported preferences/,
  );
  assert.equal(local.pendingPreferencesByOwner.a.targetLanguage, 'ja');
  assert.equal(storageWrites, 0);
  assert.equal(requests, 0);
});

test('a new account receives default preferences and its own pending patch when offline', async () => {
  const local: Record<string, any> = {
    session: { userId: 'b', accessToken: 'b', refreshToken: 'refresh', expiresAt: 9999999999 },
    preferencesOwner: 'a',
    preferencesCache: { userId: 'a', settings: { activeDeck: 'Private Deck', targetLanguage: 'fr' } },
    pendingPreferencesByOwner: { a: { targetLanguage: 'fr' }, b: { targetLanguage: 'ja' } },
    wordLookupCounts: { hello: 4 },
  };
  const sync: Record<string, any> = {
    activeDeck: 'Private Deck',
    targetLanguage: 'fr',
    uiLanguage: 'vi',
    vocabularyDecks: ['Private Deck'],
  };
  const area = (state) => ({
    get: async (query) => (typeof query === 'string' ? { [query]: state[query] } : { ...state }),
    set: async (values) => {
      Object.assign(state, values);
    },
    remove: async (key) => {
      delete state[key];
    },
  });
  const shim = createModuleShim();
  runInNewContext(source, {
    module: shim,
    exports: shim.exports,
    URL,
    Date,
    AbortController,
    setTimeout,
    clearTimeout,
    chrome: { storage: { local: area(local), sync: area(sync) } },
    fetch: async () => {
      throw new TypeError('Offline');
    },
  });
  await assert.rejects(shim.exports.syncPreferences(), /Offline/);
  assert.equal(sync.activeDeck, 'My words');
  assert.deepEqual(Array.from(sync.vocabularyDecks), ['My words']);
  assert.equal(sync.targetLanguage, 'ja');
  assert.equal(sync.uiLanguage, undefined);
  assert.equal(local.preferencesOwner, 'b');
  assert.equal(local.pendingPreferencesByOwner.a.targetLanguage, 'fr');
  assert.equal(local.pendingPreferencesByOwner.b.targetLanguage, 'ja');
  assert.equal(Object.keys(local.wordLookupCounts).length, 0);
});

test('the content preference route syncs only permitted settings and exposes no account settings', async () => {
  const local: Record<string, any> = {
    session: { userId: 'a', accessToken: 'a', refreshToken: 'refresh', expiresAt: 9999999999 },
  };
  const writes = [];
  const shim = createModuleShim();
  runInNewContext(source, {
    module: shim,
    exports: shim.exports,
    URL,
    Date,
    AbortController,
    setTimeout,
    clearTimeout,
    chrome: {
      storage: {
        local: {
          get: async () => ({ ...local }),
          set: async (values) => {
            Object.assign(local, values);
          },
        },
        sync: { set: async () => {} },
      },
    },
    fetch: async (_url, options) => {
      writes.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ settings: { activeDeck: 'Private Deck' } }) };
    },
  });
  await assert.rejects(
    shim.exports.handlePreferenceSync({ patch: { subtitleSpeed: 0.75 } }, 'web'),
    /Unsupported preferences/,
  );
  const wordCard = await shim.exports.handlePreferenceSync({ patch: { pronunciationAccent: 'UK' } }, 'web');
  const youtube = await shim.exports.handlePreferenceSync({ patch: { subtitleSpeed: 0.75 } }, 'youtube');
  assert.deepEqual(writes, [{ pronunciationAccent: 'UK' }, { subtitleSpeed: 0.75 }]);
  assert.deepEqual(Object.keys(wordCard), ['ok']);
  assert.deepEqual(Object.keys(youtube), ['ok']);
});
