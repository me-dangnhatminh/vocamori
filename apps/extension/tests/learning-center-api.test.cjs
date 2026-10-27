const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync, transformSync } = require("esbuild");
const { resolve } = require("node:path");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");

const root = resolve(__dirname, "../../..");
const sharedCode = buildSync({ entryPoints: [resolve(root, "packages/shared/src/index.ts")], bundle: true, format: "cjs", platform: "node", write: false }).outputFiles[0].text;
const shared = { exports: {} };
runInNewContext(sharedCode, { module: shared, exports: shared.exports, Intl });

function load(path, account, extra = {}) {
  const source = readFileSync(resolve(root, "apps/web/src/features", path), "utf8");
  const code = transformSync(source, { loader: "ts", format: "cjs" }).code;
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, Request, Response, URL, Date, AbortController, setTimeout, clearTimeout,
    process: { env: { SILICONFLOW_API_KEY: "server-secret" } },
    require: name => name === "@lingora/shared" ? shared.exports : { userClient: async () => account, authClient: () => ({ auth: account.auth }) }, ...extra });
  return module.exports;
}

test("anonymous translation cannot consume the server SiliconFlow key", async () => {
  const requests = [];
  const server = load("translation/server.ts", null, { fetch: async url => {
    requests.push(String(url));
    return { ok: true, json: async () => [[['hello', 'xin chào']]] };
  } });
  const response = await server.handleTranslationRequest(new Request("http://localhost/api/translate", {
    method: "POST", body: JSON.stringify({ text: "hello", sourceLanguage: "en", targetLanguage: "vi", engine: "siliconflow" }),
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).engine, "google");
  assert.equal(requests.some(url => url.includes("siliconflow")), false);
});

test("authenticated translation can use the server SiliconFlow key", async () => {
  let authorization;
  const server = load("translation/server.ts", { userId: "reader" }, { fetch: async (_url, options) => {
    authorization = options.headers.Authorization;
    return { ok: true, json: async () => ({ choices: [{ message: { content: "xin chào" } }] }) };
  } });
  const response = await server.handleTranslationRequest(new Request("http://localhost/api/translate", {
    method: "POST", headers: { Authorization: "Bearer valid" },
    body: JSON.stringify({ text: "hello", sourceLanguage: "en", targetLanguage: "vi", engine: "siliconflow" }),
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).engine, "siliconflow");
  assert.equal(authorization, "Bearer server-secret");
});

test("sentence pagination provides stable offsets and cursors", async () => {
  const rows = Array.from({ length: 501 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    source_text: `sentence ${index}`, translated_text: "", source_language: "en", target_language: "vi",
    source_url: "", timestamp_ms: null, saved_at: "2026-10-26T00:00:00.123456+00:00",
  }));
  const query = { select() { return this; }, eq() { return this; }, order() { return this; },
    async range(start, end) { return { data: rows.slice(start, end + 1), error: null }; } };
  const server = load("learning-center/sentences-server.ts", { userId: "reader", database: { from: () => query } });
  const first = await (await server.handleListSentencesRequest(new Request("http://localhost/api/sentences"))).json();
  assert.equal(first.sentences.length, 500);
  assert.equal(first.nextOffset, 500);
  assert.match(first.nextCursor, /123456/);
  const second = await (await server.handleListSentencesRequest(new Request("http://localhost/api/sentences?offset=500"))).json();
  assert.equal(second.sentences.length, 1);
  assert.equal(second.nextCursor, null);
  assert.equal((await server.handleListSentencesRequest(new Request("http://localhost/api/sentences?cursor=invalid"))).status, 400);
});

test("preferences merge preserves existing values and rejects unsupported settings", async () => {
  let written;
  const query = { select() { return this; }, eq() { return this; },
    async maybeSingle() { return { data: { settings: { sourceLanguage: "en", targetLanguage: "vi" } }, error: null }; },
    upsert(value) { written = value; return this; }, async single() { return { data: { settings: written.settings, updated_at: null }, error: null }; } };
  const server = load("preferences/server.ts", { userId: "reader", database: { from: () => query } });
  const request = body => new Request("http://localhost/api/preferences", { method: "PATCH", body: JSON.stringify(body) });
  assert.equal((await server.handlePatchPreferencesRequest(request({ subtitleSpeed: 0.7 }))).status, 400);
  const response = await server.handlePatchPreferencesRequest(request({ targetLanguage: "ja" }));
  assert.equal(response.status, 200);
  assert.equal(written.user_id, "reader");
  assert.equal(written.settings.sourceLanguage, "en");
  assert.equal(written.settings.targetLanguage, "ja");
});

test("review and overview handlers expose account and RPC failures", async () => {
  const uuid = "00000000-0000-4000-8000-000000000001";
  let failure = { code: "P0002" };
  const account = { userId: "reader", database: { rpc: async name => name === "learning_overview"
    ? { data: { dueCount: 2, newCount: 3 }, error: null } : { data: null, error: failure } } };
  const review = load("learning-center/reviews-server.ts", account);
  const request = grade => new Request("http://localhost/api/reviews", { method: "POST", body: JSON.stringify({ wordId: uuid, clientMutationId: uuid, grade }) });
  assert.equal((await review.handleReviewRequest(request("invalid"))).status, 400);
  assert.equal((await review.handleReviewRequest(request("good"))).status, 404);
  failure = { code: "23505" };
  assert.equal((await review.handleReviewRequest(request("good"))).status, 409);
  const overview = load("learning-center/overview-server.ts", account);
  const body = await (await overview.handleLearningOverviewRequest(new Request("http://localhost/api/learning/overview"))).json();
  assert.deepEqual(body.overview, { dueCount: 2, newCount: 3 });
});

test("auth validates credentials and handles sign-in, sign-up and sign-out", async () => {
  const rawSession = { access_token: "access", refresh_token: "refresh", user: { id: "reader", email: "reader@example.test" } };
  let signedOut = false;
  const auth = {
    signInWithPassword: async () => ({ data: { session: rawSession }, error: null }),
    signUp: async () => ({ data: { session: null }, error: null }),
    setSession: async () => ({ error: null }),
    signOut: async () => { signedOut = true; return { error: null }; },
  };
  const server = load("auth/server.ts", { auth });
  const request = body => new Request("http://localhost/api/auth/session", { method: "POST", body: JSON.stringify(body) });
  assert.equal((await server.handleSessionRequest(request({ action: "sign-in", email: "bad", password: "short" }))).status, 400);
  const signedIn = await (await server.handleSessionRequest(request({ action: "sign-in", email: "reader@example.test", password: "password" }))).json();
  assert.equal(signedIn.session.userId, "reader");
  const signedUp = await (await server.handleSessionRequest(request({ action: "sign-up", email: "reader@example.test", password: "password" }))).json();
  assert.equal(signedUp.confirmationRequired, true);
  assert.equal((await server.handleSessionRequest(request({ action: "sign-out", accessToken: "access", refreshToken: "refresh" }))).status, 200);
  assert.equal(signedOut, true);
});

test("sentence creation replays an existing client mutation", async () => {
  const uuid = "00000000-0000-4000-8000-000000000001";
  const existing = { id: uuid, source_text: "Hello", translated_text: "Xin chào", source_language: "en", target_language: "vi", source_url: "", timestamp_ms: null, saved_at: "2026-10-26T00:00:00Z" };
  let inserting = false;
  const query = { insert() { inserting = true; return this; }, select() { return this; }, eq() { return this; },
    async single() { if (inserting) { inserting = false; return { data: null, error: { code: "23505" } }; } return { data: existing, error: null }; } };
  const server = load("learning-center/sentences-server.ts", { userId: "reader", database: { from: () => query } });
  const response = await server.handleSaveSentenceRequest(new Request("http://localhost/api/sentences", { method: "POST", body: JSON.stringify({ sourceText: "Hello", translatedText: "Xin chào", sourceLanguage: "en", targetLanguage: "vi", clientMutationId: uuid }) }));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.replayed, true);
  assert.equal(result.sentence.id, uuid);
});
