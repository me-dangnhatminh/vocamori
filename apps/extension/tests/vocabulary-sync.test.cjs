const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");

const root = resolve(__dirname, "..");
const { outputFiles } = buildSync({
  stdin: { contents: 'import { startBackground } from "./src/background/index.ts"; startBackground();', resolveDir: root },
  bundle: true, write: false, format: "iife", platform: "browser", target: "chrome116",
  define: { __LINGORA_API_ORIGIN__: '"http://localhost:3000"' },
});
const background = outputFiles[0].text;
const wordId = "00000000-0000-4000-8000-000000000001";
const revision = "00000000-0000-4000-8000-000000000002";
const userId = "reader";
const session = { userId, email: "reader@example.com", accessToken: "token", refreshToken: "refresh",
  expiresAt: Math.floor(Date.now() / 1000) + 3600 };

function harness(initial, respond) {
  const storage = { ...initial };
  let onMessage;
  let mutationSequence = 98;
  const chrome = {
    runtime: { getURL: path => `chrome-extension://test/${path}`,
      onMessage: { addListener: listener => { onMessage = listener; } } },
    storage: { local: {
      async get(query) {
        if (query && !Array.isArray(query) && typeof query === "object") query = JSON.parse(JSON.stringify(query));
        if (typeof query === "string") return { [query]: storage[query] };
        if (Array.isArray(query)) return Object.fromEntries(query.map(key => [key, storage[key]]));
        return Object.fromEntries(Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback]));
      },
      async set(values) { Object.assign(storage, values); },
      async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete storage[key]; },
    }, sync: { async get() { return {}; }, async set() {}, async remove() {} } },
  };
  runInNewContext(background, { chrome, URL, TextEncoder, Date,
    crypto: { randomUUID: () => `00000000-0000-4000-8000-${String(++mutationSequence).padStart(12, "0")}` },
    fetch: (url, options) => respond(String(url).replace("http://localhost:3000", ""), options),
  });
  const popup = { url: "chrome-extension://test/vocabulary.html" };
  return { storage, send: message => new Promise(resolve => onMessage(message, popup, resolve)) };
}
const ok = body => ({ ok: true, status: 200, json: async () => body });

test("invalid queued word is isolated while valid words continue syncing", async () => {
  const item = word => ({ word, context: "", url: "", deck: "My words", savedAt: 1, ownerId: userId });
  const { send, storage } = harness({ session, savedWords: [item("invalid"), item("valid")] }, async (path, options) => {
    if (path === "/api/preferences") return ok({ settings: {} });
    if (path === "/api/decks") return ok({ decks: [] });
    if (path.startsWith("/api/words?")) return ok({ words: [], nextOffset: null });
    if (path === "/api/words" && options.method === "POST") {
      const words = JSON.parse(options.body).words;
      if (words.some(word => word.word === "invalid")) return { ok: false, status: 400, json: async () => ({ error: "Invalid word" }) };
      return ok({ saved: words.length });
    }
    throw new Error(`Unexpected request ${path}`);
  });
  await send({ type: "list-words" });
  assert.equal(storage.savedWords.length, 0);
  assert.equal(storage.rejectedSyncItems.length, 1);
  assert.equal(storage.rejectedSyncItems[0].item.word, "invalid");
  assert.equal(storage.rejectedSyncItems[0].ownerId, userId);
});

test("isolating a rejected word preserves a same-spelling queued word with a different part of speech", async () => {
  const base = { word: "record", context: "", url: "", deck: "My words", savedAt: 1, ownerId: userId, sourceLanguage: "en", targetLanguage: "vi" };
  const { send, storage } = harness({ session, savedWords: [{ ...base, partOfSpeech: "noun" }, { ...base, partOfSpeech: "verb" }] }, async (path, options) => {
    if (path === "/api/preferences") return ok({ settings: {} });
    if (path === "/api/decks") return ok({ decks: [] });
    if (path.startsWith("/api/words?")) return ok({ words: [], nextOffset: null });
    if (path === "/api/words" && options.method === "POST") {
      const words = JSON.parse(options.body).words;
      if (words.length > 1 || words[0].partOfSpeech === "noun") return { ok: false, status: 400, json: async () => ({ error: "Invalid word" }) };
      throw new Error("Offline");
    }
    throw new Error(`Unexpected request ${path}`);
  });
  await send({ type: "list-words" });
  assert.equal(storage.rejectedSyncItems.length, 1);
  assert.equal(storage.rejectedSyncItems[0].item.partOfSpeech, "noun");
  assert.equal(storage.savedWords.length, 1);
  assert.equal(storage.savedWords[0].partOfSpeech, "verb");
});

test("failed preference updates remain queued for their owner only", async () => {
  let offline = true;
  const writes = [];
  const { send, storage } = harness({ session }, async (path, options) => {
    if (path === "/api/preferences") {
      if (offline) throw new Error("Offline");
      if (options.method === "PATCH") writes.push(JSON.parse(options.body));
      return ok({ settings: options.method === "PATCH" ? JSON.parse(options.body) : {} });
    }
    if (path === "/api/decks") return ok({ decks: [] });
    if (path.startsWith("/api/words?")) return ok({ words: [], nextOffset: null });
    throw new Error(`Unexpected request ${path}`);
  });
  await send({ type: "sync-preferences", patch: { targetLanguage: "ja" } });
  assert.equal(storage.pendingPreferencesByOwner.reader.targetLanguage, "ja");
  storage.session = { ...session, userId: "other" };
  offline = false;
  await send({ type: "list-words" });
  assert.equal(writes.length, 0);
  storage.session = session;
  await send({ type: "list-words" });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].targetLanguage, "ja");
  assert.equal(Object.keys(storage.pendingPreferencesByOwner.reader).length, 0);
});

test("offline edit is retried for its owner and retains an intentionally empty meaning", async () => {
  let online = false;
  const sent = [];
  const word = { id: wordId, word: "subtle", context: "before", translation: "old", url: "", savedAt: 1, deck: "My words" };
  const { send, storage } = harness({ session, wordCache: { userId, words: [word], cachedAt: Date.now() } }, async (path, options) => {
    if (path === "/api/preferences") return ok({ settings: {} });
    if (path === "/api/decks") return ok({ decks: [] });
    if (path.startsWith("/api/words?")) return ok({ words: [word], nextOffset: null });
    if (path === `/api/words/${wordId}` && options.method === "PATCH") {
      sent.push(JSON.parse(options.body));
      if (!online) throw new Error("Offline");
      return ok({ ok: true });
    }
    throw new Error(`Unexpected request ${path}`);
  });
  assert.equal((await send({ type: "update-word", id: wordId, word: word.word, context: "after", translation: "" })).pending, true);
  assert.equal(storage.pendingWordEdits.length, 1);
  storage.session = { ...session, userId: "other" };
  online = true;
  await send({ type: "list-words" });
  assert.equal(sent.length, 1);
  storage.session = session;
  await send({ type: "list-words" });
  assert.equal(sent.length, 2);
  assert.equal(sent[1].translation, "");
  assert.equal(storage.pendingWordEdits.length, 0);
});

test("Side Panel loads every vocabulary page after the 500-word boundary", async () => {
  const offsets = [];
  const { send, storage } = harness({ session }, async path => {
    if (path === "/api/preferences") return ok({ settings: {} });
    if (path === "/api/decks") return ok({ decks: [] });
    const offset = Number(new URL(path, "http://localhost").searchParams.get("offset"));
    offsets.push(offset);
    const length = offset < 1000 ? 500 : 1;
    return ok({ words: Array.from({ length }, (_, index) => ({ id: `${offset + index}`, word: `word${offset + index}`,
      deck: "My words", savedAt: 1 })), nextOffset: length === 500 ? offset + 500 : null });
  });
  const result = await send({ type: "list-words" });
  assert.equal(result.words.length, 1001);
  assert.deepEqual(offsets, [0, 500, 1000]);
  assert.equal(storage.wordCache.words.length, 1001);
});

test("offline deletion stays hidden, retries, and never crosses account owners", async () => {
  let online = false;
  let deletions = 0;
  const word = { id: wordId, revision, word: "subtle", context: "", url: "", savedAt: 1, deck: "My words" };
  const { send, storage } = harness({ session, wordCache: { userId, words: [word], cachedAt: Date.now() } },
    async (path, options) => {
      if (path === "/api/preferences") return ok({ settings: {} });
      if (path === `/api/words/${wordId}?revision=${revision}` && options.method === "DELETE") {
        deletions++;
        if (!online) throw new Error("Offline");
        return ok({ ok: true });
      }
      if (path.startsWith("/api/words?offset=")) return ok({ words: [], nextOffset: null });
      throw new Error(`Unexpected request ${path}`);
    });
  assert.equal((await send({ type: "delete-word", id: wordId, revision, word: "subtle", wordIdentity: "en\u0000subtle\u0000unknown\u0000vi" })).pending, true);
  assert.equal(storage.pendingDeletions.length, 1);
  assert.equal((await send({ type: "list-words" })).words.length, 0);
  const attemptsBeforeSwitch = deletions;
  storage.session = { ...session, userId: "other" };
  online = true;
  await send({ type: "list-words" });
  assert.equal(deletions, attemptsBeforeSwitch, "another account must not retry the tombstone");
  assert.equal(storage.pendingDeletions.length, 1);
  storage.session = session;
  await send({ type: "list-words" });
  assert.equal(deletions, attemptsBeforeSwitch + 1);
  assert.equal(storage.pendingDeletions.length, 0);
});

test("deleting one language keeps a same-spelled word in another language", async () => {
  const words = [
    { id: wordId, revision, word: "fine", sourceLanguage: "en", targetLanguage: "vi", context: "", url: "", savedAt: 1, deck: "My words" },
    { id: "00000000-0000-4000-8000-000000000002", word: "fine", sourceLanguage: "en", targetLanguage: "ja", context: "", url: "", savedAt: 1, deck: "My words" },
  ];
  const { send, storage } = harness({ session, wordCache: { userId, words, cachedAt: Date.now() } }, async path => {
    if (path === "/api/preferences") return ok({ settings: {} });
    throw new Error("Offline");
  });
  await send({ type: "delete-word", id: wordId, revision, word: "fine", wordIdentity: "en\u0000fine\u0000unknown\u0000vi" });
  const result = await send({ type: "list-words" });
  assert.equal(result.words.length, 1);
  assert.equal(result.words[0].targetLanguage, "ja");
  assert.equal(storage.pendingDeletions.length, 1);
});

test("deleting a synced word also cancels its pending save in the same language", async () => {
  const word = { id: wordId, revision, word: "fine", sourceLanguage: "en", targetLanguage: "vi", context: "", url: "", savedAt: 1, deck: "My words" };
  const { id: _id, ...queued } = word;
  const { send, storage } = harness({ session, savedWords: [{ ...queued, ownerId: userId }], wordCache: { userId, words: [word], cachedAt: Date.now() } }, async () => { throw new Error("Offline"); });
  await send({ type: "delete-word", id: wordId, revision, word: "fine", targetLanguage: "vi", wordIdentity: "en\u0000fine\u0000unknown\u0000vi", queuedSavedAt: 1 });
  assert.equal(storage.savedWords.length, 0);
  assert.equal(storage.pendingDeletions.length, 1);
});

test("review retries the same mutation ID and keeps the latest SRS", async () => {
  let online = false;
  const mutationIds = [];
  const word = { id: wordId, word: "subtle", context: "", url: "", savedAt: 1, deck: "My words",
    srs: { stage: "new", intervalDays: 0, easeFactor: 2.5, reps: 0, lapses: 0, dueAt: 0, lastReviewedAt: 0 } };
  const { send, storage } = harness({ session, wordCache: { userId, words: [word], cachedAt: Date.now() } },
    async (path, options) => {
      if (path === "/api/preferences") return ok({ settings: {} });
      if (path === "/api/reviews") {
        mutationIds.push(JSON.parse(options.body).clientMutationId);
        if (!online) throw new Error("Offline");
        return ok({ review: { stage: "review", intervalDays: 1, easeFactor: 2.5, reps: 1, lapses: 0,
          dueAt: new Date(Date.now() + 86400000).toISOString(), lastReviewedAt: new Date().toISOString() } });
      }
      if (path.startsWith("/api/words?offset=")) return ok({ words: [word], nextOffset: null });
      throw new Error(`Unexpected request ${path}`);
    });
  assert.equal((await send({ type: "review-word", id: wordId, word: "subtle", grade: "good" })).pending, true);
  assert.equal(storage.pendingReviews.length, 1);
  online = true;
  const result = await send({ type: "list-words" });
  assert.deepEqual(mutationIds, [mutationIds[0], mutationIds[0]]);
  assert.equal(storage.pendingReviews.length, 0);
  assert.equal(result.words[0].srs.reps, 1);
});

test("a partially synced review batch keeps the later offline grade visible", async () => {
  let online = false;
  let sent = 0;
  const word = { id: wordId, word: "subtle", context: "", url: "", savedAt: 1, deck: "My words",
    srs: { stage: "new", intervalDays: 0, easeFactor: 2.5, reps: 0, lapses: 0, dueAt: 0, lastReviewedAt: 0 } };
  const { send, storage } = harness({ session, wordCache: { userId, words: [word], cachedAt: Date.now() } },
    async (path) => {
      if (path === "/api/preferences") return ok({ settings: {} });
      if (path === "/api/reviews") {
        if (!online) throw new Error("Offline");
        sent++;
        if (sent === 2) throw new Error("Intermittent failure");
        return ok({ review: { stage: "review", intervalDays: 1, easeFactor: 2.5, reps: 1, lapses: 0,
          dueAt: new Date(Date.now() + 86400000).toISOString(), lastReviewedAt: new Date().toISOString() } });
      }
      if (path.startsWith("/api/words?offset=")) return ok({ words: [word], nextOffset: null });
      throw new Error(`Unexpected request ${path}`);
    });
  await send({ type: "review-word", id: wordId, word: "subtle", grade: "good" });
  await send({ type: "review-word", id: wordId, word: "subtle", grade: "good" });
  assert.equal(storage.pendingReviews.length, 2);
  online = true;
  const result = await send({ type: "list-words" });
  assert.equal(storage.pendingReviews.length, 1);
  assert.equal(result.words[0].srs.reps, 2);
});
