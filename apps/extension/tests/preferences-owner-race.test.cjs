const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");

const source = buildSync({ entryPoints: [resolve(__dirname, "../src/features/preferences/background.ts")], bundle: true,
  write: false, format: "cjs", platform: "browser", define: { __LINGORA_API_ORIGIN__: '"https://lingora.test"' } }).outputFiles[0].text;

test("Web recall settings do not consume Chrome sync item quota", async () => {
  const local = { session: { userId: "a", accessToken: "token", refreshToken: "refresh", expiresAt: 9999999999 } }, sync = {};
  const area = state => ({
    get: async query => typeof query === "string" ? { [query]: state[query] } : Array.isArray(query)
      ? Object.fromEntries(query.map(key => [key, state[key]]))
      : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async values => { Object.assign(state, values); }, remove: async key => { delete state[key]; },
  });
  const shim = { exports: {} };
  const settings = { targetLanguage: "vi", recallSettings: { "My words": { order: "priority", scope: "dueNew", mode: "flashcard", limit: 10, direction: "envi" } } };
  runInNewContext(source, { module: shim, exports: shim.exports, chrome: { storage: { local: area(local), sync: area(sync) } },
    fetch: async () => ({ ok: true, json: async () => ({ settings }) }), URL, Date, AbortController, setTimeout, clearTimeout });
  await shim.exports.syncPreferences();
  assert.equal(sync.targetLanguage, "vi");
  assert.equal(sync.recallSettings, undefined);
  assert.ok(local.preferencesCache.settings.recallSettings);
});

test("an anonymous preference queued before sign-in cannot be claimed by the next account", async () => {
  const makeSession = userId => ({ userId, accessToken: userId, refreshToken: "refresh", expiresAt: 9999999999 });
  const local = { session: makeSession("a") }, sync = {}, requests = [];
  const area = state => ({
    get: async query => typeof query === "string" ? { [query]: state[query] } : Array.isArray(query)
      ? Object.fromEntries(query.map(key => [key, state[key]]))
      : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async values => { Object.assign(state, values); }, remove: async key => { delete state[key]; },
  });
  const chrome = { storage: { local: area(local), sync: area(sync) } };
  let release;
  const fetch = async (url, options) => {
    requests.push({ owner: options.headers.Authorization, method: options.method, body: options.body });
    if (requests.length === 1) await new Promise(resolve => { release = resolve; });
    return { ok: true, json: async () => ({ settings: {} }) };
  };
  const shim = { exports: {} };
  runInNewContext(source, { module: shim, exports: shim.exports, chrome, fetch, URL, Date, AbortController, setTimeout, clearTimeout });
  const first = shim.exports.syncPreferences().catch(error => error.message);
  while (!release) await new Promise(resolve => setImmediate(resolve));
  delete local.session;
  const anonymous = shim.exports.syncPreferences({ activeDeck: "anonymous deck" }).catch(error => error.message);
  // Let syncPreferences capture the anonymous owner before account B signs in.
  await new Promise(resolve => setImmediate(resolve));
  local.session = makeSession("b");
  release();
  assert.equal(await first, "Account changed");
  assert.equal(await anonymous, "Account changed");
  await shim.exports.syncPreferences();
  assert.equal(local.pendingPreferences?.activeDeck, undefined);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].owner, "Bearer b");
  assert.equal(requests[1].method, undefined, "B must fetch settings without PATCHing the stale anonymous change");
});

test("a queued operation for another account cannot claim anonymous legacy preferences", async () => {
  const makeSession = userId => ({ userId, accessToken: userId, refreshToken: "refresh", expiresAt: 9999999999 });
  const local = { session: makeSession("blocker") }, sync = {}, requests = [];
  const area = state => ({
    get: async query => typeof query === "string" ? { [query]: state[query] } : Array.isArray(query)
      ? Object.fromEntries(query.map(key => [key, state[key]]))
      : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async values => { Object.assign(state, values); }, remove: async key => { delete state[key]; },
  });
  let release;
  const fetch = async (_url, options) => {
    requests.push(options);
    if (requests.length === 1) await new Promise(resolve => { release = resolve; });
    return { ok: true, json: async () => ({ settings: {} }) };
  };
  const shim = { exports: {} };
  runInNewContext(source, { module: shim, exports: shim.exports, chrome: { storage: { local: area(local), sync: area(sync) } },
    fetch, URL, Date, AbortController, setTimeout, clearTimeout });
  const first = shim.exports.syncPreferences().catch(error => error.message);
  while (!release) await new Promise(resolve => setImmediate(resolve));
  local.session = makeSession("a");
  local.pendingPreferences = { activeDeck: "local deck" };
  const stale = shim.exports.syncPreferences({ targetLanguage: "ja" }).catch(error => error.message);
  await new Promise(resolve => setImmediate(resolve));
  local.session = makeSession("b");
  release();
  assert.equal(await first, "Account changed");
  assert.equal(await stale, "Account changed");
  assert.equal(local.pendingPreferences.activeDeck, "local deck");
  assert.equal(local.pendingPreferencesByOwner, undefined, "A must not claim legacy preferences after B signs in");
  assert.equal(requests.length, 1);
});

test("sign-in waits for an in-progress anonymous preference write", async () => {
  const combined = buildSync({ stdin: {
    contents: 'export {syncPreferences} from "./src/features/preferences/background.ts"; export {createAuthService} from "./src/features/auth/background.ts";',
    resolveDir: resolve(__dirname, ".."), loader: "ts",
  }, bundle: true, write: false, format: "cjs", platform: "browser", define: { __LINGORA_API_ORIGIN__: '"https://lingora.test"' } }).outputFiles[0].text;
  const local = {}, sync = {}, writes = [];
  const session = { userId: "b", accessToken: "token", refreshToken: "refresh", expiresAt: 9999999999 };
  let releaseWrite;
  const area = (state, name) => ({
    get: async query => typeof query === "string" ? { [query]: state[query] } : Array.isArray(query)
      ? Object.fromEntries(query.map(key => [key, state[key]]))
      : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async values => {
      if (name === "local" && values.pendingPreferences?.activeDeck) await new Promise(resolve => { releaseWrite = resolve; });
      Object.assign(state, values);
      if (name === "local") writes.push(Object.keys(values));
    },
    remove: async key => { for (const item of Array.isArray(key) ? key : [key]) delete state[item]; },
  });
  const chrome = { storage: { local: area(local, "local"), sync: area(sync, "sync") } };
  const shim = { exports: {} };
  const fetch = async () => ({ ok: true, json: async () => ({ session }) });
  runInNewContext(combined, { module: shim, exports: shim.exports, chrome, fetch, URL, Date, AbortController, setTimeout, clearTimeout });
  const auth = shim.exports.createAuthService({ syncPending: async () => {}, syncPendingSentences: async () => {},
    syncPreferences: async () => {}, fetchAllWordsFromApi: async () => [], broadcastHighlights: async () => {} });
  const anonymous = shim.exports.syncPreferences({ activeDeck: "local deck" }).catch(error => error.message);
  while (!releaseWrite) await new Promise(resolve => setImmediate(resolve));
  const signIn = auth.handle({ type: "sign-in", email: "reader@example.test", password: "password" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(local.session, undefined, "sign-in must not cross the pending owner check and write");
  releaseWrite();
  assert.equal(await anonymous, "Sign in to sync settings");
  await signIn;
  assert.equal(local.session.userId, "b");
  assert.ok(writes.findIndex(keys => keys.includes("pendingPreferences")) < writes.findIndex(keys => keys.includes("session")));
});
