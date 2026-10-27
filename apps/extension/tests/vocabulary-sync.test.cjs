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

test("Side Panel loads every vocabulary page after the 500-word boundary", async () => {
  const offsets = [];
  const { send, storage } = harness({ session }, async path => {
    if (path === "/api/preferences") return ok({ settings: {} });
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
  const word = { id: wordId, word: "subtle", context: "", url: "", savedAt: 1, deck: "My words" };
  const { send, storage } = harness({ session, wordCache: { userId, words: [word], cachedAt: Date.now() } },
    async (path, options) => {
      if (path === "/api/preferences") return ok({ settings: {} });
      if (path === `/api/words/${wordId}` && options.method === "DELETE") {
        deletions++;
        if (!online) throw new Error("Offline");
        return ok({ ok: true });
      }
      if (path.startsWith("/api/words?offset=")) return ok({ words: [], nextOffset: null });
      throw new Error(`Unexpected request ${path}`);
    });
  assert.equal((await send({ type: "delete-word", id: wordId, word: "subtle" })).pending, true);
  assert.equal(storage.pendingDeletions.length, 1);
  assert.equal(storage.wordCache.words.length, 0);
  storage.session = { ...session, userId: "other" };
  online = true;
  await send({ type: "list-words" });
  assert.equal(deletions, 1, "another account must not retry the tombstone");
  assert.equal(storage.pendingDeletions.length, 1);
  storage.session = session;
  await send({ type: "list-words" });
  assert.equal(deletions, 2);
  assert.equal(storage.pendingDeletions.length, 0);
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
