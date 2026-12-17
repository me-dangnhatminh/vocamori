import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
const root = resolve(__dirname, '..');
function load(entry, globals) {
  const result = buildSync({
    entryPoints: [resolve(root, entry)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    define: { __VOCAMORI_API_ORIGIN__: '"https://vocamori.test"' },
  });
  const module = createModuleShim();
  runInNewContext(result.outputFiles[0].text, { module, exports: module.exports, ...globals });
  return module.exports;
}

function storageArea(state) {
  return {
    get: async (query) =>
      typeof query === 'string'
        ? { [query]: state[query] }
        : Array.isArray(query)
          ? Object.fromEntries(query.map((key) => [key, state[key]]))
          : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async (values) => Object.assign(state, values),
    remove: async (key) => {
      for (const item of Array.isArray(key) ? key : [key]) delete state[item];
    },
  };
}

test('session bridge accepts only the configured top-level origin and protects account ownership', async () => {
  let onMessage;
  const state: Record<string, any> = {
    savedWords: [{ word: 'local', context: 'local', savedAt: 1, deck: 'My words', url: '', ownerId: null }],
  };
  const session = {
    userId: 'user-a',
    email: 'a@example.test',
    accessToken: 'access',
    refreshToken: 'refresh',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  };
  const chrome = {
    runtime: {
      id: 'extension-id',
      getURL: (path) => `chrome-extension://extension-id/${path}`,
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: { local: storageArea(state), sync: storageArea({}) },
    tabs: { query: (_query, callback) => callback([]), sendMessage: (_id, _message, callback) => callback({}) },
  };
  const fetch = async (url, options: Record<string, any> = {}) => {
    if (String(url).endsWith('/api/auth/session')) {
      const action = JSON.parse(options.body).action;
      return { ok: true, json: async () => (action === 'refresh' ? { session } : { ok: true }) };
    }
    if (String(url).includes('/api/preferences')) return { ok: true, json: async () => ({ settings: {} }) };
    return { ok: true, json: async () => ({ words: [] }) };
  };
  load('src/background/index.ts', {
    chrome,
    fetch,
    URL,
    TextEncoder,
    AbortController,
    setTimeout,
    clearTimeout,
    Date,
  }).startBackground();
  const good = {
    id: 'extension-id',
    frameId: 0,
    url: 'https://vocamori.test/home',
    tab: { id: 1, url: 'https://vocamori.test/home' },
  };
  const send = (message, sender = good) => new Promise<any>((resolve) => onMessage(message, sender, resolve));
  assert.equal((await send({ type: 'bridge-status' }, { ...good, frameId: 1 })).error, 'Unsupported page');
  assert.equal(
    (await send({ type: 'bridge-status' }, { ...good, url: 'https://vocamori.test.evil/home' })).error,
    'Unsupported page',
  );
  assert.equal((await send({ type: 'bridge-status' }, { ...good, id: 'other' })).error, 'Unsupported page');
  const adopted = await send({ type: 'bridge-adopt-session', session });
  assert.equal(adopted.session.userId, 'user-a');
  assert.equal(adopted.localWordCount, 1);
  assert.equal(state.savedWords[0].ownerId, null);
  const status = await send({ type: 'bridge-status' });
  assert.equal(status.userId, 'user-a');
  assert.equal(status.session, undefined);
  assert.equal(
    (await send({ type: 'bridge-adopt-session', session: { ...session, userId: 'user-b' } })).conflict,
    true,
  );
  assert.equal(state.session.userId, 'user-a');
  assert.equal((await send({ type: 'bridge-resolve-local-words', userId: 'user-a', choice: 'keep' })).ok, true);
  assert.equal(state.savedWords[0].ownerId, null);
  assert.equal((await send({ type: 'bridge-status' })).localWordCount, 0);
  assert.equal((await send({ type: 'bridge-sign-out', userId: 'user-a' })).ok, true);
  assert.equal(state.session, undefined);
  assert.deepEqual([...(await send({ type: 'bridge-status' })).signedOutUserIds], ['user-a']);
  state.session = { ...session, userId: 'user-b', email: 'b@example.test' };
  assert.deepEqual(
    [...(await send({ type: 'bridge-status' })).signedOutUserIds],
    ['user-a'],
    'another account must not erase the sign-out marker',
  );
});

test("sign-in refreshes the new owner's preferences when sentence replay fails", async () => {
  const session = { userId: 'user-b', email: 'b@example.test', accessToken: 'access', refreshToken: 'refresh' };
  const state: Record<string, any> = {};
  const { createAuthService } = load('src/features/auth/background.ts', {
    chrome: { storage: { local: storageArea(state) } },
    fetch: async () => ({ ok: true, json: async () => ({ session }) }),
  });
  const steps = [];
  const auth = createAuthService({
    syncPending: async () => {
      steps.push('words');
    },
    syncPendingSentences: async () => {
      steps.push('sentences');
      throw new Error('Offline');
    },
    syncPreferences: async (owner) => {
      steps.push(owner);
      assert.equal(state.session.userId, owner);
    },
    fetchAllWordsFromApi: async () => assert.fail('A failed replay should skip cache warmup'),
    broadcastHighlights: async () => {
      steps.push('highlights');
    },
  });
  assert.equal((await auth.handle({ type: 'sign-in' })).email, session.email);
  assert.deepEqual(steps, ['words', 'sentences', 'user-b', 'highlights']);
});

test('simultaneous background callers share one refresh token rotation', async () => {
  const state: Record<string, any> = {
    session: {
      userId: 'user-a',
      email: 'a@example.test',
      accessToken: 'old',
      refreshToken: 'old-refresh',
      expiresAt: 1,
    },
  };
  let calls = 0;
  const chrome = { storage: { local: storageArea(state) } };
  const fetch = async () => {
    calls++;
    await new Promise<any>((resolve) => setTimeout(resolve, 10));
    return {
      ok: true,
      json: async () => ({
        session: {
          userId: 'user-a',
          email: 'a@example.test',
          accessToken: 'new',
          refreshToken: 'new-refresh',
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
        },
      }),
    };
  };
  const api = load('src/features/auth/session.ts', { chrome, fetch, setTimeout, clearTimeout, AbortController, Date });
  const [first, second] = await Promise.all([api.getCurrentSession('user-a'), api.getCurrentSession('user-a')]);
  assert.equal(calls, 1);
  assert.equal(first.refreshToken, 'new-refresh');
  assert.equal(second.refreshToken, 'new-refresh');
});

test('importing local words concurrently with an offline save retains both', async () => {
  let onMessage;
  const session = {
    userId: 'user-a',
    email: 'a@example.test',
    accessToken: 'access',
    refreshToken: 'refresh',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  };
  const state: Record<string, any> = {
    session,
    savedWords: [
      { word: 'first', context: '', savedAt: 1, deck: 'My words', url: 'https://example.test', ownerId: null },
    ],
  };
  const local = storageArea(state);
  const get = local.get;
  local.get = async (query) => {
    const value = await get(query);
    await new Promise<any>((resolve) => setTimeout(resolve, 5));
    return value;
  };
  const chrome = {
    runtime: {
      id: 'extension-id',
      getURL: (path) => `chrome-extension://extension-id/${path}`,
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: { local, sync: storageArea({}) },
    tabs: { query: (_query, callback) => callback([]), sendMessage: (_id, _message, callback) => callback({}) },
  };
  const fetch = async () => {
    throw new Error('offline');
  };
  load('src/background/index.ts', {
    chrome,
    fetch,
    URL,
    TextEncoder,
    AbortController,
    setTimeout,
    clearTimeout,
    Date,
    crypto: require('node:crypto').webcrypto,
  }).startBackground();
  const sender = {
    id: 'extension-id',
    frameId: 0,
    url: 'https://vocamori.test/home',
    tab: { id: 1, url: 'https://vocamori.test/home' },
  };
  const send = (message) => new Promise<any>((resolve) => onMessage(message, sender, resolve));
  const [imported, saved] = await Promise.all([
    send({ type: 'bridge-resolve-local-words', userId: 'user-a', choice: 'import' }),
    send({ type: 'save-word', item: { word: 'second', context: '', deck: 'My words' } }),
  ]);
  assert.equal(imported.ok, true);
  assert.equal(saved.saved, true);
  assert.deepEqual([...state.savedWords].map((word) => word.word).sort(), ['first', 'second']);
  assert.equal(state.savedWords.find((word) => word.word === 'first').ownerId, 'user-a');
  assert.equal(state.savedWords.find((word) => word.word === 'second').ownerId, 'user-a');
});

const jwtFor = (sessionId) => `e30.${Buffer.from(JSON.stringify({ session_id: sessionId })).toString('base64url')}.sig`;
const oldSessionId = '11111111-1111-4111-8111-111111111111';
const newSessionId = '22222222-2222-4222-8222-222222222222';

function memoryStorage() {
  const entries = new Map();
  return {
    get length() {
      return entries.size;
    },
    key: (index) => [...entries.keys()][index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
}

test('queued Web sign-out stores only session ID and retries after reconnect', async () => {
  const storage = memoryStorage();
  const { queueExtensionSignOut, flushExtensionSignOuts } = load(
    '../web/src/features/auth/pending-extension-signout.ts',
    {},
  );
  const session = { userId: 'user-a', accessToken: jwtFor(oldSessionId), refreshToken: 'private-refresh' };
  assert.equal(queueExtensionSignOut(storage, session), oldSessionId);
  assert.equal(storage.getItem(storage.key(0)), oldSessionId);
  assert.equal(
    JSON.stringify([...Array(storage.length)].map((_, i) => storage.getItem(storage.key(i)))).includes(
      'private-refresh',
    ),
    false,
  );
  const calls = [];
  const request = async (type, payload) => {
    calls.push({ type, payload });
    return type === 'bridge-status' ? { userId: null } : { ok: true };
  };
  const result = await flushExtensionSignOuts(storage, { userId: 'user-a' }, request);
  assert.equal(result.userId, null);
  assert.equal(storage.length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), {
    type: 'bridge-sign-out',
    payload: { userId: 'user-a', sessionId: oldSessionId },
  });
});

test('late Web sign-out does not clear a newer Extension login for the same account', async () => {
  let onMessage;
  const state: Record<string, any> = {
    session: { userId: 'user-a', accessToken: jwtFor(newSessionId), refreshToken: 'new', expiresAt: 9999999999 },
  };
  const chrome = {
    runtime: {
      id: 'extension-id',
      getURL: (path) => `chrome-extension://extension-id/${path}`,
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: { local: storageArea(state), sync: storageArea({}) },
    tabs: { query: (_query, callback) => callback([]), sendMessage: (_id, _message, callback) => callback({}) },
  };
  load('src/background/index.ts', {
    chrome,
    fetch: async () => {
      throw Error('unexpected network call');
    },
    URL,
    TextEncoder,
    AbortController,
    setTimeout,
    clearTimeout,
    Date,
  }).startBackground();
  const sender = {
    id: 'extension-id',
    frameId: 0,
    url: 'https://vocamori.test/home',
    tab: { id: 1, url: 'https://vocamori.test/home' },
  };
  const result = await new Promise<any>((resolve) =>
    onMessage({ type: 'bridge-sign-out', userId: 'user-a', sessionId: oldSessionId }, sender, resolve),
  );
  assert.equal(result.stale, true);
  assert.equal(state.session.refreshToken, 'new');
});

test('sign-out cannot remove a newer same-account session during an in-flight request', async () => {
  let onMessage, release, started;
  const oldSession = {
    userId: 'user-a',
    accessToken: jwtFor(oldSessionId),
    refreshToken: 'old',
    expiresAt: 9999999999,
  };
  const state: Record<string, any> = { session: oldSession };
  const startedRequest = new Promise<any>((resolve) => {
    started = resolve;
  });
  const waiting = new Promise<any>((resolve) => {
    release = resolve;
  });
  const chrome = {
    runtime: {
      id: 'extension-id',
      getURL: (path) => `chrome-extension://extension-id/${path}`,
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: { local: storageArea(state), sync: storageArea({}) },
    tabs: { query: (_query, callback) => callback([]), sendMessage: (_id, _message, callback) => callback({}) },
  };
  const fetch = async () => {
    started();
    await waiting;
    return { ok: true, json: async () => ({ ok: true }) };
  };
  load('src/background/index.ts', {
    chrome,
    fetch,
    URL,
    TextEncoder,
    AbortController,
    setTimeout,
    clearTimeout,
    Date,
  }).startBackground();
  const sender = {
    id: 'extension-id',
    frameId: 0,
    url: 'https://vocamori.test/home',
    tab: { id: 1, url: 'https://vocamori.test/home' },
  };
  const promise = new Promise<any>((resolve) =>
    onMessage({ type: 'bridge-sign-out', userId: 'user-a', sessionId: oldSessionId }, sender, resolve),
  );
  await startedRequest;
  state.session = { ...oldSession, accessToken: jwtFor(newSessionId), refreshToken: 'new' };
  release();
  assert.equal((await promise).error, 'Account changed');
  assert.equal(state.session.refreshToken, 'new');
});

test('queued sign-out rechecks session after background routing', async () => {
  let onMessage;
  const oldSession = {
    userId: 'user-a',
    accessToken: jwtFor(oldSessionId),
    refreshToken: 'old',
    expiresAt: 9999999999,
  };
  const newSession = { ...oldSession, accessToken: jwtFor(newSessionId), refreshToken: 'new' };
  const state: Record<string, any> = { session: oldSession };
  const local = storageArea(state),
    get = local.get;
  local.get = async (query) => {
    if (query === 'session') state.session = newSession;
    return get(query);
  };
  const chrome = {
    runtime: {
      id: 'extension-id',
      getURL: (path) => `chrome-extension://extension-id/${path}`,
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: { local, sync: storageArea({}) },
    tabs: { query: (_query, callback) => callback([]), sendMessage: (_id, _message, callback) => callback({}) },
  };
  load('src/background/index.ts', {
    chrome,
    fetch: async () => {
      throw Error('unexpected network call');
    },
    URL,
    TextEncoder,
    AbortController,
    setTimeout,
    clearTimeout,
    Date,
  }).startBackground();
  const sender = {
    id: 'extension-id',
    frameId: 0,
    url: 'https://vocamori.test/home',
    tab: { id: 1, url: 'https://vocamori.test/home' },
  };
  const result = await new Promise<any>((resolve) =>
    onMessage({ type: 'bridge-sign-out', userId: 'user-a', sessionId: oldSessionId }, sender, resolve),
  );
  assert.equal(result.stale, true);
  assert.equal(state.session.refreshToken, 'new');
});

test('queued sign-out survives a failed retry and never signs out a different account', async () => {
  const storage = memoryStorage();
  const { queueExtensionSignOut, flushExtensionSignOuts } = load(
    '../web/src/features/auth/pending-extension-signout.ts',
    {},
  );
  queueExtensionSignOut(storage, { userId: 'user-a', accessToken: jwtFor(oldSessionId), refreshToken: 'private' });
  assert.equal(await flushExtensionSignOuts(storage, { userId: 'user-a' }, async () => null), null);
  assert.equal(storage.length, 1, 'a transient failure keeps the request for another attempt');
  let calls = 0;
  const status = await flushExtensionSignOuts(storage, { userId: 'user-b' }, async () => {
    calls++;
    return { ok: true };
  });
  assert.equal(status.userId, 'user-b');
  assert.equal(calls, 0);
  assert.equal(storage.length, 0, 'an Extension holding another account no longer contains the old session');
});

test('explicit Web recovery replaces an older session of the same account', async () => {
  let onMessage;
  const oldSession = {
    userId: 'user-a',
    email: 'a@example.test',
    accessToken: jwtFor(oldSessionId),
    refreshToken: 'old',
    expiresAt: 9999999999,
  };
  const recovered = { ...oldSession, accessToken: jwtFor(newSessionId), refreshToken: 'recovered' };
  const rotated = { ...recovered, refreshToken: 'rotated' };
  const state: Record<string, any> = { session: oldSession },
    broadcasts = [];
  const chrome = {
    runtime: {
      id: 'extension-id',
      getURL: (path) => `chrome-extension://extension-id/${path}`,
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: { local: storageArea(state), sync: storageArea({}) },
    tabs: {
      query: (_query, callback) => callback([{ id: 1 }]),
      sendMessage: (_id, message, callback) => {
        broadcasts.push(message);
        callback?.({});
      },
    },
  };
  const fetch = async (url, options: Record<string, any> = {}) => {
    if (String(url).endsWith('/api/auth/session')) {
      const body = JSON.parse(options.body);
      return { ok: true, json: async () => (body.action === 'refresh' ? { session: rotated } : { ok: true }) };
    }
    return { ok: true, json: async () => ({ words: [], settings: {} }) };
  };
  load('src/background/index.ts', {
    chrome,
    fetch,
    URL,
    TextEncoder,
    AbortController,
    setTimeout,
    clearTimeout,
    Date,
  }).startBackground();
  const sender = {
    id: 'extension-id',
    frameId: 0,
    url: 'https://vocamori.test/home',
    tab: { id: 1, url: 'https://vocamori.test/home' },
  };
  const send = (message) => new Promise<any>((resolve) => onMessage(message, sender, resolve));
  const ordinary = await send({ type: 'bridge-adopt-session', session: recovered });
  assert.equal(
    ordinary.session.refreshToken,
    'old',
    'without explicit replacement the Extension keeps refresh ownership',
  );
  const result = await send({ type: 'bridge-adopt-session', session: recovered, replace: true });
  assert.equal(result.session.refreshToken, 'rotated');
  assert.equal(state.session.refreshToken, 'rotated');
  assert.equal(broadcasts.find((item) => item.type === 'bridge-auth-changed').sessionId, oldSessionId);
});

test('a sign-out event for an old session is ignored by a new session of the same user', () => {
  const window: Record<string, any> = { location: { origin: 'https://vocamori.test' } };
  const { isExtensionSignOut } = load('../web/src/features/auth/extension-session.ts', { window });
  const event = {
    source: window,
    origin: 'https://vocamori.test',
    data: {
      channel: 'lingora.auth.v1',
      direction: 'extension',
      event: 'signed-out',
      userId: 'user-a',
      sessionId: oldSessionId,
    },
  };
  assert.equal(isExtensionSignOut(event, 'user-a', jwtFor(oldSessionId)), true);
  assert.equal(isExtensionSignOut(event, 'user-a', jwtFor(newSessionId)), false);
});

test('standalone Web refresh is serialized across tabs and cannot resurrect sign-out', async () => {
  const { refreshStandaloneSession } = load('../web/src/features/auth/standalone-session.ts', {});
  const storage = memoryStorage();
  const old = {
    userId: 'user-a',
    email: 'a@example.test',
    accessToken: jwtFor(oldSessionId),
    refreshToken: 'old',
    expiresAt: 1,
  };
  const next = { ...old, refreshToken: 'new', expiresAt: Math.floor(Date.now() / 1000) + 3600 };
  storage.setItem('lingora-session', JSON.stringify(old));
  let tail = Promise.resolve(),
    calls = 0;
  const locks = {
    request: (_name, callback) => {
      const result = tail.then(callback);
      tail = result.catch(() => {});
      return result;
    },
  };
  const request = async () => {
    calls++;
    await new Promise<any>((resolve) => setTimeout(resolve, 5));
    return { ok: true, json: async () => ({ session: next }) };
  };
  const [first, second] = await Promise.all([
    refreshStandaloneSession(storage, old, request, locks),
    refreshStandaloneSession(storage, old, request, locks),
  ]);
  assert.equal(calls, 1);
  assert.equal(first.refreshToken, 'new');
  assert.equal(second.refreshToken, 'new');
  storage.setItem('lingora-session', JSON.stringify(old));
  let release, started;
  const startedRequest = new Promise<any>((resolve) => {
    started = resolve;
  });
  const wait = new Promise<any>((resolve) => {
    release = resolve;
  });
  const pending = refreshStandaloneSession(
    storage,
    old,
    async () => {
      started();
      await wait;
      return { ok: true, json: async () => ({ session: next }) };
    },
    locks,
  );
  await startedRequest;
  storage.removeItem('lingora-session');
  release();
  await assert.rejects(pending, /Account changed/);
  assert.equal(storage.getItem('lingora-session'), null);
});
