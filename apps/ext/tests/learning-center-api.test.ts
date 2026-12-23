import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync, transformSync } from 'esbuild';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import * as dictionary from '../../../packages/dictionary/src/index.ts';
import { lookupAmericanIpa } from '../../../packages/dictionary/src/ipa.ts';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
const root = resolve(__dirname, '../../..');
const sharedCode = buildSync({
  entryPoints: [resolve(root, 'packages/shared/src/index.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  write: false,
}).outputFiles[0].text;
const shared = createModuleShim();
runInNewContext(sharedCode, { module: shared, exports: shared.exports, Intl, URL, TextEncoder });

function load(path, account, extra = {}) {
  const source = readFileSync(resolve(root, 'apps/web/src/features', path), 'utf8');
  const code = transformSync(source, { loader: 'ts', format: 'cjs' }).code;
  const module = createModuleShim();
  runInNewContext(code, {
    module,
    exports: module.exports,
    Request,
    Response,
    URL,
    Date,
    AbortController,
    AbortSignal,
    Uint8Array,
    setTimeout,
    clearTimeout,
    process: { env: { SILICONFLOW_API_KEY: 'server-secret' } },
    require: (name) =>
      name === './confirmation'
        ? { confirmationOptions: async () => undefined }
        : name === '@vocamori/shared'
          ? shared.exports
          : name === '@vocamori/dictionary'
            ? dictionary
            : name === '@vocamori/dictionary/ipa'
              ? { lookupAmericanIpa }
              : { userClient: async () => account, authClient: () => ({ auth: account.auth }) },
    ...extra,
  });
  return module.exports;
}

test('dictionary audio checks redirects, MIME and bounded response bodies', async () => {
  const request = (url) => new Request(`http://localhost/api/dictionary/audio?url=${encodeURIComponent(url)}`);
  const target = 'https://api.dictionaryapi.dev/audio.mp3';
  let calls = 0;
  const redirects = load('dictionary/server.ts', null, {
    fetch: async (_url, options) => {
      assert.equal(options.redirect, 'manual');
      calls++;
      return new Response(null, { status: 302, headers: { location: 'https://evil.example/audio' } });
    },
  });
  assert.equal((await redirects.handleDictionaryAudioRequest(request(target))).status, 400);
  assert.equal(calls, 1);
  const html = load('dictionary/server.ts', null, {
    fetch: async () => new Response('<svg/>', { headers: { 'content-type': 'text/html' } }),
  });
  assert.equal((await html.handleDictionaryAudioRequest(request(target))).status, 502);
  const oversized = load('dictionary/server.ts', null, {
    fetch: async () => new Response(new Uint8Array(5 * 1024 * 1024 + 1), { headers: { 'content-type': 'audio/mpeg' } }),
  });
  assert.equal((await oversized.handleDictionaryAudioRequest(request(target))).status, 502);
  const audio = load('dictionary/server.ts', null, {
    fetch: async () => new Response('sound', { headers: { 'content-type': 'audio/mpeg' } }),
  });
  const response = await audio.handleDictionaryAudioRequest(request(target));
  assert.equal(await response.text(), 'sound');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('content-disposition'), 'attachment');
  assert.equal((await audio.handleDictionaryAudioRequest(request('https://evil.example/x'))).status, 400);
});

test('dictionary fetches apply a deadline and report aborted providers', async () => {
  const server = load('dictionary/server.ts', null, {
    fetch: async (_url, options) => {
      assert.ok(options.signal);
      throw new Error('aborted');
    },
  });
  const lookup = new Request('http://localhost/api/dictionary', {
    method: 'POST',
    body: JSON.stringify({ word: 'word' }),
  });
  assert.equal((await server.handleDictionaryLookupRequest(lookup)).status, 503);
  assert.equal(
    (
      await server.handleDictionaryAudioRequest(
        new Request('http://localhost/api/dictionary/audio?url=https%3A%2F%2Fssl.gstatic.com%2Fa.mp3'),
      )
    ).status,
    503,
  );
});

test('dictionary audio aborts a stalled upstream at the six-second deadline', { timeout: 9000 }, async () => {
  const server = load('dictionary/server.ts', null, {
    fetch: async (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        const watchdog = setTimeout(() => reject(new Error('upstream was not aborted')), 8000);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(watchdog);
            reject(signal.reason);
          },
          { once: true },
        );
      }),
  });
  const started = Date.now();
  const response = await server.handleDictionaryAudioRequest(
    new Request('http://localhost/api/dictionary/audio?url=https%3A%2F%2Fssl.gstatic.com%2Fa.mp3'),
  );
  const elapsed = Date.now() - started;
  assert.equal(response.status, 503);
  assert.ok(elapsed >= 5900 && elapsed < 7500, `expected the 6,000ms abort, observed ${elapsed}ms`);
});

test('dictionary audio route allows 120 requests and limits the 121st in production', async () => {
  const output = buildSync({
    entryPoints: [resolve(root, 'apps/web/src/app/api/dictionary/audio/route.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
  }).outputFiles[0].text;
  const module = createModuleShim();
  let upstreamCalls = 0;
  runInNewContext(output, {
    module,
    exports: module.exports,
    Request,
    Response,
    URL,
    Date,
    Map,
    Uint8Array,
    AbortSignal,
    require,
    process: { env: { NODE_ENV: 'production' } },
    fetch: async () => {
      upstreamCalls++;
      return new Response('sound', { headers: { 'content-type': 'audio/mpeg' } });
    },
  });
  const request = () =>
    new Request('http://localhost/api/dictionary/audio?url=https%3A%2F%2Fssl.gstatic.com%2Fa.mp3', {
      headers: { 'x-forwarded-for': '192.0.2.120' },
    });
  for (let index = 0; index < 120; index++) assert.equal((await module.exports.GET(request())).status, 200);
  const limited = await module.exports.GET(request());
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal(upstreamCalls, 120, 'a limited request must not reach the audio provider');
});

test('rate-limited routes reach their handlers in production without Redis', async () => {
  const cases = [
    ['auth/session', 'POST', 'Invalid action'],
    ['translate', 'POST', 'Invalid text or language'],
    ['dictionary', 'POST', 'Invalid word'],
    ['dictionary/audio', 'GET', 'Invalid audio URL'],
  ];
  for (const [path, method, error] of cases) {
    const output = buildSync({
      entryPoints: [resolve(root, 'apps/web/src/app/api', path, 'route.ts')],
      bundle: true,
      format: 'cjs',
      platform: 'node',
      write: false,
    }).outputFiles[0].text;
    const module = createModuleShim();
    runInNewContext(output, {
      module,
      exports: module.exports,
      Request,
      Response,
      Headers,
      URL,
      URLSearchParams,
      Date,
      Map,
      Uint8Array,
      AbortSignal,
      TextEncoder,
      TextDecoder,
      Buffer,
      setTimeout,
      clearTimeout,
      require,
      process: { env: { NODE_ENV: 'production' } },
      fetch: async () => {
        throw new Error('unexpected upstream request');
      },
    });
    const request = new Request(
      `http://localhost/api/${path}`,
      method === 'POST' ? { method, body: '{}' } : { method },
    );
    const response = await module.exports[method](request);
    assert.equal(response.status, 400, path);
    assert.equal((await response.json()).error, error, path);
  }
});

test('dictionary lookup shares one deadline across fallback candidates', async () => {
  const signals = [];
  const server = load('dictionary/server.ts', null, {
    fetch: async (_url, options) => {
      signals.push(options.signal);
      if (signals.length === 1) return new Response(null, { status: 404 });
      throw new Error('deadline expired');
    },
  });
  const request = new Request('http://localhost/api/dictionary', {
    method: 'POST',
    body: JSON.stringify({ word: 'running' }),
  });
  assert.equal((await server.handleDictionaryLookupRequest(request)).status, 503);
  assert.equal(signals.length, 3, 'two primary candidates and one secondary lookup');
  assert.equal(signals[0], signals[1]);
  assert.notEqual(signals[1], signals[2], 'reserve time for the secondary source within the total budget');
});

test('word-only dictionary clients receive an English entry with proxied audio and reject phrases', async () => {
  const audio = 'https://api.dictionaryapi.dev/light.mp3';
  const urls: string[] = [];
  const service = load('dictionary/server.ts', null, {
    fetch: async (url: string) => {
      urls.push(url);
      return Response.json([{ word: 'light', phonetics: [{ audio, text: '/provider/' }] }]);
    },
  });
  const lookup = (word: string) =>
    service.handleDictionaryLookupRequest(
      new Request('http://localhost/api/dictionary', { method: 'POST', body: JSON.stringify({ word }) }),
    );
  const response = await lookup('light');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    entry: {
      word: 'light',
      surfaceWord: 'light',
      lemma: 'light',
      phonetics: [
        { audio: `http://localhost/api/dictionary/audio?url=${encodeURIComponent(audio)}`, text: '/provider/' },
      ],
    },
  });
  assert.equal((await lookup('phát triển')).status, 400);
  assert.deepEqual(urls, ['https://api.dictionaryapi.dev/api/v2/entries/en/light']);
});

test('dictionary fills missing IPA for the exact input and preserves provider audio and lemma', async () => {
  const audio = 'https://api.dictionaryapi.dev/media/pronunciations/en/run-us.mp3';
  const service = load('dictionary/server.ts', null, {
    fetch: async (url: string) =>
      url.endsWith('/ran')
        ? new Response(null, { status: 404 })
        : Response.json([{ word: 'run', phonetics: [{ audio }] }]),
  });
  const response = await service.handleDictionaryLookupRequest(
    new Request('http://localhost/api/dictionary', { method: 'POST', body: JSON.stringify({ word: 'ran' }) }),
  );
  assert.equal(response.status, 200);
  const { entry } = await response.json();
  assert.equal(entry.lemma, 'run');
  assert.equal(entry.surfaceWord, 'ran');
  const parsed = shared.exports.parseDictionaryEntry(entry, (url) => url);
  assert.equal(parsed.phonetic, 'ˈɹæn');
  assert.equal(parsed.pronunciations.US.phonetic, parsed.phonetic);
  assert.equal(new URL(parsed.pronunciations.US.audio).searchParams.get('url'), audio);
});

test('dictionary lookup distinguishes a provider failure from a missing word', async () => {
  for (const status of [404, 429, 503]) {
    const service = load('dictionary/server.ts', null, {
      fetch: async () => new Response(null, { status }),
    });
    const response = await service.handleDictionaryLookupRequest(
      new Request('http://localhost/api/dictionary', {
        method: 'POST',
        body: JSON.stringify({ word: 'running' }),
      }),
    );
    assert.equal(response.status, status === 404 ? 200 : 503);
    if (status === 404) assert.deepEqual(await response.json(), { entry: null });
  }
});

test('translation cancels a pending body read and stops fallback when the caller disconnects', async () => {
  const controller = new AbortController();
  let attempts = 0;
  const server = load('translation/server.ts', null, {
    fetch: async (_url, { signal }) => {
      attempts++;
      return {
        ok: true,
        json: () =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            controller.abort();
          }),
      };
    },
  });
  const response = await server.handleTranslationRequest(
    new Request('http://localhost/api/translate', {
      method: 'POST',
      signal: controller.signal,
      body: JSON.stringify({ text: 'hello', sourceLanguage: 'en', targetLanguage: 'vi' }),
    }),
  );
  assert.equal(response.status, 503);
  assert.equal(attempts, 1);
});

test('translation does not repeat comparison providers on the fallback path', async () => {
  const hosts = [];
  const server = load('translation/server.ts', null, {
    fetch: async (url) => {
      hosts.push(url.hostname);
      return url.hostname === 'clients5.google.com' ? Response.json(['xin chào']) : new Response(null, { status: 503 });
    },
  });
  const response = await server.handleTranslationRequest(
    new Request('http://localhost/api/translate', {
      method: 'POST',
      body: JSON.stringify({ text: 'hello', sourceLanguage: 'en', targetLanguage: 'vi', compare: true }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).engine, 'microsoft');
  assert.equal(hosts.length, new Set(hosts).size);
});

test('anonymous translation cannot consume the server SiliconFlow key', async () => {
  const requests = [];
  const server = load('translation/server.ts', null, {
    fetch: async (url) => {
      requests.push(String(url));
      return { ok: true, json: async () => [[['hello', 'xin chào']]] };
    },
  });
  const response = await server.handleTranslationRequest(
    new Request('http://localhost/api/translate', {
      method: 'POST',
      body: JSON.stringify({ text: 'hello', sourceLanguage: 'en', targetLanguage: 'vi', engine: 'siliconflow' }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).engine, 'google');
  assert.equal(
    requests.some((url) => url.includes('siliconflow')),
    false,
  );
});

test('authenticated translation can use the server SiliconFlow key', async () => {
  let authorization;
  const server = load(
    'translation/server.ts',
    { userId: 'reader' },
    {
      fetch: async (_url, options) => {
        authorization = options.headers.Authorization;
        return { ok: true, json: async () => ({ choices: [{ message: { content: 'xin chào' } }] }) };
      },
    },
  );
  const response = await server.handleTranslationRequest(
    new Request('http://localhost/api/translate', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid' },
      body: JSON.stringify({ text: 'hello', sourceLanguage: 'en', targetLanguage: 'vi', engine: 'siliconflow' }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).engine, 'siliconflow');
  assert.equal(authorization, 'Bearer server-secret');
});

test('sentence pagination provides stable offsets and cursors', async () => {
  const rows = Array.from({ length: 501 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    source_text: `sentence ${index}`,
    translated_text: '',
    source_language: 'en',
    target_language: 'vi',
    source_url: '',
    timestamp_ms: null,
    saved_at: '2026-10-26T00:00:00.123456+00:00',
  }));
  const query = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    order() {
      return this;
    },
    async range(start, end) {
      return { data: rows.slice(start, end + 1), error: null };
    },
  };
  const server = load('vocabulary/sentences-server.ts', { userId: 'reader', database: { from: () => query } });
  const first = await (await server.handleListSentencesRequest(new Request('http://localhost/api/sentences'))).json();
  assert.equal(first.sentences.length, 500);
  assert.equal(first.nextOffset, 500);
  assert.match(first.nextCursor, /123456/);
  const second = await (
    await server.handleListSentencesRequest(new Request('http://localhost/api/sentences?offset=500'))
  ).json();
  assert.equal(second.sentences.length, 1);
  assert.equal(second.nextCursor, null);
  assert.equal(
    (await server.handleListSentencesRequest(new Request('http://localhost/api/sentences?cursor=invalid'))).status,
    400,
  );
});

test('preferences merge preserves existing values and rejects unsupported settings', async () => {
  let written;
  const server = load('preferences/server.ts', {
    userId: 'reader',
    database: {
      rpc: async (name, args) => {
        assert.equal(name, 'merge_user_preferences');
        written = args.p_patch;
        return { data: [{ settings: { sourceLanguage: 'en', ...written }, updated_at: null }], error: null };
      },
    },
  });
  const request = (body) =>
    new Request('http://localhost/api/preferences', { method: 'PATCH', body: JSON.stringify(body) });
  assert.equal((await server.handlePatchPreferencesRequest(request({ subtitleSpeed: 0.7 }))).status, 400);
  const response = await server.handlePatchPreferencesRequest(request({ targetLanguage: 'ja' }));
  assert.equal(response.status, 200);
  assert.equal(written.targetLanguage, 'ja');
  assert.equal((await response.json()).settings.sourceLanguage, 'en');
});

test('review and overview handlers expose account and RPC failures', async () => {
  const uuid = '00000000-0000-4000-8000-000000000001';
  let failure = { code: 'P0002' };
  const account = {
    userId: 'reader',
    database: {
      rpc: async (name) =>
        name === 'learning_overview'
          ? { data: { dueCount: 2, newCount: 3 }, error: null }
          : { data: null, error: failure },
    },
  };
  const review = load('learning-center/reviews-server.ts', account);
  const request = (grade) =>
    new Request('http://localhost/api/reviews', {
      method: 'POST',
      body: JSON.stringify({ wordId: uuid, clientMutationId: uuid, grade }),
    });
  assert.equal((await review.handleReviewRequest(request('invalid'))).status, 400);
  assert.equal((await review.handleReviewRequest(request('good'))).status, 404);
  failure = { code: '23505' };
  assert.equal((await review.handleReviewRequest(request('good'))).status, 409);
  const overview = load('learning-center/overview-server.ts', account);
  const body = await (
    await overview.handleLearningOverviewRequest(new Request('http://localhost/api/learning/overview'))
  ).json();
  assert.deepEqual(body.overview, { dueCount: 2, newCount: 3 });
});

test('review history is authenticated, bounded and scoped to the selected deck', async () => {
  const calls = [];
  const query = {
    select(value) {
      calls.push(['select', value]);
      return this;
    },
    eq(key, value) {
      calls.push(['eq', key, value]);
      return this;
    },
    order(key, options) {
      calls.push(['order', key, options.ascending]);
      return this;
    },
    limit(value) {
      calls.push(['limit', value]);
      return this;
    },
    then(resolve) {
      resolve({
        data: [
          {
            id: 'r1',
            vocab_id: 'v1',
            grade: 'hard',
            reviewed_at: '2026-01-01T00:00:00Z',
            vocabs: { word: 'learn', deck: 'A' },
          },
        ],
        error: null,
      });
    },
  };
  const server = load('learning-center/reviews-server.ts', {
    userId: 'reader',
    database: {
      from(table) {
        assert.equal(table, 'reviews');
        return query;
      },
    },
  });
  const response = await server.handleListReviewsRequest(new Request('http://localhost/api/reviews?limit=30&deck=A'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await response.json()).reviews, [
    { id: 'r1', wordId: 'v1', word: 'learn', deck: 'A', grade: 'hard', reviewedAt: '2026-01-01T00:00:00Z' },
  ]);
  assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'user_id' && call[2] === 'reader'));
  assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'vocabs.deck' && call[2] === 'A'));
  assert.ok(calls.some((call) => call[0] === 'limit' && call[1] === 30));
  assert.equal(
    (await server.handleListReviewsRequest(new Request('http://localhost/api/reviews?limit=101'))).status,
    400,
  );
  const anonymous = load('learning-center/reviews-server.ts', null);
  assert.equal((await anonymous.handleListReviewsRequest(new Request('http://localhost/api/reviews'))).status, 401);
});

test('auth validates credentials and handles sign-in, sign-up and sign-out', async () => {
  const rawSession = {
    access_token: 'access',
    refresh_token: 'refresh',
    user: { id: 'reader', email: 'reader@example.test' },
  };
  let signedOut = false;
  const auth = {
    signInWithPassword: async () => ({ data: { session: rawSession }, error: null }),
    signUp: async () => ({ data: { session: null }, error: null }),
    setSession: async () => ({ error: null }),
    signOut: async () => {
      signedOut = true;
      return { error: null };
    },
  };
  const server = load('auth/server.ts', { auth });
  const request = (body) =>
    new Request('http://localhost/api/auth/session', { method: 'POST', body: JSON.stringify(body) });
  assert.equal(
    (await server.handleSessionRequest(request({ action: 'sign-in', email: 'bad', password: 'short' }))).status,
    400,
  );
  const signedIn = await (
    await server.handleSessionRequest(
      request({ action: 'sign-in', email: 'reader@example.test', password: 'password' }),
    )
  ).json();
  assert.equal(signedIn.session.userId, 'reader');
  const signedUp = await (
    await server.handleSessionRequest(
      request({ action: 'sign-up', email: 'reader@example.test', password: 'password' }),
    )
  ).json();
  assert.equal(signedUp.confirmationRequired, true);
  assert.equal(
    (await server.handleSessionRequest(request({ action: 'sign-out', accessToken: 'access', refreshToken: 'refresh' })))
      .status,
    200,
  );
  assert.equal(signedOut, true);
});

test('sentence creation replays an existing client mutation', async () => {
  const uuid = '00000000-0000-4000-8000-000000000001';
  const existing = {
    id: uuid,
    source_text: 'Hello',
    translated_text: 'Xin chào',
    source_language: 'en',
    target_language: 'vi',
    source_url: '',
    timestamp_ms: null,
    saved_at: '2026-10-26T00:00:00Z',
  };
  let inserting = false;
  const query = {
    insert() {
      inserting = true;
      return this;
    },
    select() {
      return this;
    },
    eq() {
      return this;
    },
    async single() {
      if (inserting) {
        inserting = false;
        return { data: null, error: { code: '23505' } };
      }
      return { data: existing, error: null };
    },
  };
  const server = load('vocabulary/sentences-server.ts', { userId: 'reader', database: { from: () => query } });
  const response = await server.handleSaveSentenceRequest(
    new Request('http://localhost/api/sentences', {
      method: 'POST',
      body: JSON.stringify({
        sourceText: 'Hello',
        translatedText: 'Xin chào',
        sourceLanguage: 'en',
        targetLanguage: 'vi',
        clientMutationId: uuid,
      }),
    }),
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.replayed, true);
  assert.equal(result.sentence.id, uuid);
});

test('an upstream challenge recovers English definitions without exposing context or substituting lemma audio', async () => {
  const urls = [];
  const server = load('dictionary/server.ts', null, {
    fetch: async (url) => {
      urls.push(new URL(url));
      if (urls.length === 1) return new Response('Challenge', { status: 403 });
      return Response.json([...Array(12), [null, ['verb', [[null], ['move quickly']], 'run']]]);
    },
  });
  const response = await server.handleDictionaryLookupRequest(
    new Request('http://localhost/api/dictionary', {
      method: 'POST',
      body: JSON.stringify({ word: 'ran', context: 'private text' }),
    }),
  );
  assert.equal(response.status, 200);
  const { entry } = await response.json();
  assert.equal(entry.surfaceWord, 'ran');
  assert.equal(entry.lemma, 'run');
  assert.equal(entry.dictionarySource, 'google');
  assert.equal(entry.meanings[0].definitions[0].definition, 'move quickly');
  assert.deepEqual(entry.phonetics, [{ accent: 'US', text: '/ˈɹæn/' }]);
  assert.equal(urls.length, 2);
  assert.equal(urls[1].hostname, 'translate.googleapis.com');
  assert.equal(urls[1].searchParams.get('q'), 'ran');
  assert.equal(urls[1].searchParams.has('context'), false);
});

test('cancelling dictionary lookup prevents any secondary request', async () => {
  const controller = new AbortController();
  let calls = 0;
  const server = load('dictionary/server.ts', null, {
    fetch: async () => {
      calls++;
      controller.abort();
      throw new Error('aborted');
    },
  });
  const request = new Request('http://localhost/api/dictionary', {
    method: 'POST',
    signal: controller.signal,
    body: JSON.stringify({ word: 'ran' }),
  });
  assert.equal((await server.handleDictionaryLookupRequest(request)).status, 503);
  assert.equal(calls, 1);
});
