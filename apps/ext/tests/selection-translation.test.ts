import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';
import { createModuleShim } from '../../../scripts/testing/module-shim.ts';

const buildWorker = (origin: string, hybrid = false) =>
  buildSync({
    entryPoints: [resolve(import.meta.dirname, '../src/features/translation/background.ts')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'browser',
    target: 'chrome116',
    define: { __VOCAMORI_HYBRID__: String(hybrid), __VOCAMORI_API_ORIGIN__: JSON.stringify(origin) },
  }).outputFiles[0].text;

const bundle = buildWorker('https://vocamori.test');
const preview = buildWorker('https://preview.vercel.app');
const tab = { id: 9, url: 'https://news.reader.test/' };
const ok = (data: object) => ({ ok: true, json: async () => data });
function fixture(
  provider?: (url: string, init: RequestInit, input: Record<string, string>) => unknown,
  worker = bundle,
) {
  const settings: Record<string, unknown> = {};
  const local: Record<string, unknown> = {};
  const calls: Array<{ url: string; body: Record<string, string>; signal: AbortSignal }> = [];
  let changed: (changes: object, area: string) => void;
  let time = 0;
  const chrome = {
    storage: {
      local: { get: async () => local },
      sync: { get: async () => settings },
      onChanged: {
        addListener(fn) {
          changed = fn;
        },
      },
    },
    runtime: { getURL: (path) => 'chrome-extension://test/' + path },
  };
  const shim = createModuleShim();
  runInNewContext(worker, {
    setTimeout,
    clearTimeout,
    module: shim,
    chrome,
    URL,
    TextEncoder,
    AbortController,
    AbortSignal,
    TypeError,
    Date: { now: () => time },
    fetch: async (url, init) => {
      const body = JSON.parse(init.body || '{}');
      calls.push({ url, body, signal: init.signal });
      if (provider) return provider(url, init, body);
      if (url.endsWith('/api/dictionary')) return ok({ entry: null });
      return ok({ translation: 'result ' + calls.length });
    },
  });
  const service = shim.exports.createTranslationService();
  const select = (text: string, options: object = {}, sender: object = { tab }) =>
    service.translateSelection({ text, sourceLanguage: 'en', language: 'vi', ...options }, sender);
  return {
    calls,
    select,
    settings,
    local,
    service,
    chrome,
    advance: (ms: number) => {
      time += ms;
    },
    change: (changes: object, area: string) => changed(changes, area),
  };
}

test('the worker checks site access even for cached selections, hover and dictionary requests', async () => {
  const { select, service, calls, settings, chrome } = fixture();
  await select('a phrase');
  settings.siteRules = { blacklist: ['reader.test'], whitelist: ['other.test'] };
  await assert.rejects(select('a phrase'), /Unsupported page/);
  await assert.rejects(select('hover', { hover: true }), /Unsupported page/);
  await assert.rejects(
    service.lookupWord({ word: 'bank', sourceLanguage: 'en', language: 'vi' }, { tab }),
    /Unsupported page/,
  );
  settings.siteMode = 'whitelist';
  await assert.rejects(select('a phrase'), /Unsupported page/);
  const allowed = { tab: { id: 1, url: 'https://other.test' } };
  await assert.rejects(select('a phrase', {}, { ...allowed, frameId: 4 }), /Unsupported page/);
  await assert.rejects(select('a phrase', {}, { tab: { url: 'https://name@other.test' } }), /Unsupported page/);
  await assert.rejects(select('a phrase', {}, { ...allowed, url: tab.url }), /Unsupported page/);
  assert.equal(calls.length, 1);
  await select('a phrase', {}, allowed);
  chrome.storage.sync.get = async () => {
    throw new Error('unavailable');
  };
  await assert.rejects(select('a phrase', {}, allowed), /unavailable/);
  assert.equal(calls.length, 2);
});

test('selection cache isolates context, languages, engines, model, owner and tab and expires after five minutes', async () => {
  const { select, calls, local, advance, settings } = fixture();
  const options = { context: 'I put off the meeting.' };
  const run = (patch = {}, sender = { tab }) => select('put off', { ...options, ...patch }, sender);
  await run();
  await run();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.context, undefined);
  await run({ context: 'We put off our trip.' });
  await run({ language: 'fr' });
  await run({ sourceLanguage: 'fr' });
  await run({ engine: 'mymemory' });
  await run({ engine: 'siliconflow' });
  assert.equal(calls.at(-1).body.context, undefined);
  settings.siliconflowModel = 'saved/model';
  await run({ engine: 'siliconflow' });
  assert.equal(calls.at(-1).body.model, 'saved/model');
  await run({}, { tab: { ...tab, id: 10 } });
  assert.equal(calls.length, 8);
  local.session = { userId: 'reader' };
  await run();
  await run();
  assert.equal(calls.length, 9);
  advance(300000);
  await run();
  assert.equal(calls.length, 10);
  for (let i = 0; i < 100; i++) await select('other phrase ' + i);
  await run();
  assert.equal(calls.length, 111);
});

test('only an authorized contextual engine receives a bounded selection window. Keyed calls and comparisons stay uncached', async () => {
  const { select, calls, local } = fixture();
  const options = { context: 'a '.repeat(320) + 'We put off our trip.', engine: 'siliconflow' };
  local.session = { userId: 'reader', accessToken: 'token', expiresAt: 9999999999 };
  await select('put off', options);
  const { context } = calls[0].body;
  assert.ok(context.length <= 400);
  assert.ok(context.includes('put off'));
  await select('put off', { ...options, context: 'a different paragraph' });
  assert.equal(calls.at(-1).body.context, undefined);
  await select('put off', { ...options, apiKey: 'example' });
  await select('put off', { ...options, apiKey: 'example' });
  await select('put off', { compare: true });
  await select('put off', { compare: true });
  assert.equal(calls.length, 6);
});

test('identical pending lookups share a request, a new selection aborts both calls but leaves hover and other tabs active', async () => {
  const { select, calls } = fixture((url, init, body) => {
    if (body.word === 'bank' || body.text === 'bank')
      return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
    return ok({ translation: 'ok' });
  });
  const first = assert.rejects(select('bank'), /Selection changed/);
  const duplicate = assert.rejects(select('bank'), /Selection changed/);
  await select('a phrase', { hover: true });
  await select('different tab', {}, { tab: { ...tab, id: 10 } });
  assert.equal(calls.length, 4);
  assert.ok(calls.every((c) => !c.signal.aborted));
  await select('next phrase');
  await Promise.all([first, duplicate]);
  assert.equal(calls.length, 5);
  assert.ok(calls.slice(0, 2).every((c) => c.signal.aborted));
  assert.ok(calls.slice(2).every((c) => !c.signal.aborted));
});

test('an account change or a site rule change cancels current requests and clears cached translations', async () => {
  for (const [area, changes] of [
    ['local', { session: { newValue: { userId: 'new' } } }],
    ['sync', { siteRules: {} }],
  ] as const) {
    const { select, calls, change } = fixture((_url, init, body) => {
      if (body.text === 'not yet')
        return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
      return ok({ translation: 'ok' });
    });
    await select('cached phrase');
    const pending = assert.rejects(select('not yet'), /Selection changed/);
    await select('another lookup', { hover: true });
    change(changes, area);
    await pending;
    await select('cached phrase');
    assert.equal(calls.length, 4);
  }
});

test('unavailable dictionary responses do not poison the cache or bypass API rate limits. A missing entry is distinct', async () => {
  let attempt = 0;
  const { select, calls } = fixture((url) => {
    if (url.endsWith('/api/dictionary')) {
      if (++attempt === 1) return { ok: false, status: 429, json: async () => ({}) };
      throw new TypeError('Offline');
    }
    if (url.startsWith('https://api.dictionaryapi.dev/')) return { ok: false, status: 404 };
    return ok({ translation: 'ngân hàng' });
  });
  const transient = await select('bank');
  assert.equal(transient.dictionaryUnavailable, true);
  assert.equal(transient.translation, 'ngân hàng');
  assert.equal(calls.length, 2);
  const missing = await select('bank');
  assert.equal(missing.dictionaryUnavailable, false);
  assert.equal(missing.definitions.length, 0);
  assert.ok(calls.some((c) => c.url.startsWith('https://api.dictionaryapi.dev/')));
});

test('superseding a direct fallback stops both provider chains before trying another destination', async () => {
  let count = 0;
  let started: () => void;
  const pending = new Promise<void>((resolve) => {
    started = resolve;
  });
  const { select, calls } = fixture((url, init, body) => {
    if (body.text === 'next selection') return ok({ translation: 'ok' });
    if (url.startsWith('https://vocamori.test/')) throw new TypeError('Offline');
    if (++count === 2) started();
    return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
  });
  const first = assert.rejects(select('running'), /Selection changed/);
  await pending;
  await select('next selection');
  await first;
  assert.equal(calls.length, 5);
  assert.equal(count, 2);
  assert.ok(calls.slice(0, 4).every((c) => c.signal.aborted));
});

test('a primary provider can recover immediately after a fallback', async () => {
  let retry = false;
  const { select, calls } = fixture(() => {
    if (retry) return ok({ translation: 'primary', engine: 'google' });
    retry = true;
    return ok({ translation: 'temporary', engine: 'mymemory', fallback: true });
  });
  assert.equal((await select('a sentence')).engine, 'mymemory');
  assert.equal((await select('a sentence')).engine, 'google');
  assert.equal((await select('a sentence')).engine, 'google');
  assert.equal(calls.length, 2);
});

test('a Vercel challenge lets a clean Preview use direct captions and dictionary without retrying each cue', async () => {
  const origin = 'https://preview.vercel.app';
  let protectedDeployment = true;
  const { calls, select, advance, service } = fixture((url, init) => {
    if (url.startsWith(origin))
      return protectedDeployment
        ? { ok: false, status: 401, json: async () => ({ protection: { vercel_auth_enabled: true } }) }
        : ok({ translation: 'recovered' });
    assert.equal(init.headers, undefined);
    if (url.startsWith('https://api.dictionaryapi.dev/')) return { ok: false, status: 403 };
    const query = new URL(url).searchParams;
    if (query.get('dt') === 'md') {
      assert.equal(query.get('q'), 'ran');
      return ok([...Array(12), [['verb', [['move quickly']], 'run']]]);
    }
    return ok([[['chạy']]]);
  }, preview);
  const caption = (source) =>
    service.translateCaption(
      { source, sourceLanguage: 'en', language: 'vi' },
      { tab: { url: 'https://www.youtube.com/watch?v=abcdefghijk' } },
    );
  assert.equal((await caption('We ran.')).translation, 'chạy');
  const word = await select('ran');
  assert.equal(word.lemma, 'run');
  assert.equal(word.dictionarySource, 'google');
  assert.equal(word.dictionaryUnavailable, false);
  assert.equal(word.translation, 'chạy');
  assert.equal(calls.filter((x) => x.url.startsWith(origin)).length, 1);
  advance(61000);
  protectedDeployment = false;
  assert.equal((await caption('We ran home.')).translation, 'recovered');
});

test('application denials and rate limits cannot enable direct lookup', async () => {
  for (const status of [401, 403, 429, 503]) {
    const { calls, select } = fixture(() => ({ ok: false, status, json: async () => ({ error: 'Denied' }) }), preview);
    await assert.rejects(select('ran'));
    assert.equal(calls.length, 2);
    assert.ok(calls.every((x) => x.url.startsWith('https://preview.vercel.app/api/')));
  }
});

const hybridBundle = buildWorker('https://vocamori.test', true);
test('hybrid selection shares eligible calls, expires, invalidates versions and skips personal or partial results', async () => {
  let datasetVersion: string | null = 'one';
  const { select, advance, calls, change } = fixture((url, _init, { word }) => {
    assert.ok(url.endsWith('/api/dictionary'));
    return ok({
      word,
      sourceLanguage: 'en',
      targetLanguage: 'vi',
      partial: word === 'partial',
      datasetVersion,
      meanings: { v: ['chạy'] },
      senses: [{ lemma: 'run', group: 'v', text: 'chạy', sources: ['sqlite'] }],
    });
  }, hybridBundle);
  const [a, b] = await Promise.all([select('running'), select('running')]);
  assert.equal(a.lemma, 'run');
  assert.equal(b.partOfSpeech, 'verb');
  await select('running');
  assert.equal(calls.length, 1);
  advance(300000);
  await select('running');
  assert.equal(calls.length, 2);
  await select('running', { mode: 'withTranslation' });
  assert.equal(calls.length, 3);
  datasetVersion = 'two';
  await select('other');
  await select('running');
  assert.equal(calls.length, 5);
  for (let i = 0; i < 2; i++) {
    await select('running', { context: 'running here' });
    await select('partial');
    await select('running', { apiKey: 'private' });
  }
  assert.equal(calls.length, 11);
  change({ session: { oldValue: { userId: 'a' }, newValue: { userId: 'b' } } }, 'local');
  await select('running');
  assert.equal(calls.length, 12);
  datasetVersion = null;
  await select('rollback');
  assert.equal((await select('running')).datasetVersion, null);
  await select('running');
  assert.equal(calls.length, 15);
});
test('hybrid recognizes a legacy entry once, without downgrading on service errors', async () => {
  const old = fixture(
    (url) => (url.endsWith('/api/dictionary') ? ok({ entry: null }) : ok({ translation: 'cũ' })),
    hybridBundle,
  );
  assert.equal((await old.select('old')).translation, 'cũ');
  assert.equal(old.calls.length, 2);
  for (const status of [401, 403, 429, 503]) {
    const denied = fixture(() => ({ ok: false, status, json: async () => ({ error: 'Unavailable' }) }), hybridBundle);
    await assert.rejects(denied.select('running'));
    assert.equal(denied.calls.length, 1);
  }
});

test('hybrid protected Preview keeps structured direct senses separate and uncached', async () => {
  const origin = 'https://preview.vercel.app';
  const { calls, select } = fixture(
    (url) => {
      if (url.startsWith(origin))
        return { ok: false, status: 401, json: async () => ({ protection: { vercel_auth_enabled: true } }) };
      assert.ok(url.startsWith('https://translate.googleapis.com/'));
      return ok([
        [['nhẹ']],
        [
          ['noun', ['ánh sáng']],
          ['other', ['sáng màu']],
        ],
      ]);
    },
    buildWorker(origin, true),
  );
  const result = await select('light');
  assert.equal(result.partial, true);
  assert.equal(result.translation, 'ánh sáng');
  assert.equal(result.partOfSpeech, 'noun');
  assert.deepEqual(Array.from(result.meanings.web), ['sáng màu', 'nhẹ']);
  await select('light');
  assert.equal(calls.length, 3);
});
