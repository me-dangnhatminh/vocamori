import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { US_IPA_PATH } from '../src/features/dictionary/local-ipa.ts';

function bundle(path: string) {
  return buildSync({
    entryPoints: [resolve(import.meta.dirname, path)],
    bundle: true,
    platform: 'browser',
    loader: { '.css': 'text' },
    format: 'cjs',
    write: false,
    target: 'chrome116',
  }).outputFiles[0].text;
}
const worker = bundle('../src/features/translation/learning-worker.ts');
const ui = bundle('../src/content/web/learning.ts');
const item = {
  word: 'run',
  sourceLanguage: 'en',
  targetLanguage: 'vi',
  translation: 'chạy',
  context: 'I run every morning.',
};
const page = (path = '/page') => {
  const url = 'https://reader.test' + path;
  return { id: 'unit', frameId: 0, url, tab: { url, id: 1 } };
};
const popup = { id: 'unit', url: 'chrome-extension://unit/popup.html' };
function fixture(fetch?: (url: URL) => Promise<Response>) {
  const local: Record<string, any> = {};
  const sync: Record<string, unknown> = {};
  const chrome = {
    runtime: { id: 'unit', getURL: (path: string) => 'chrome-extension://unit/' + path },
    storage: {
      local: {
        async get(keys: string | string[]) {
          return structuredClone(
            Object.fromEntries(
              [keys]
                .flat()
                .filter((k) => k in local)
                .map((k) => [k, local[k]]),
            ),
          );
        },
        async set(values) {
          Object.assign(local, structuredClone(values));
        },
      },
      sync: { get: async () => sync },
    },
  };
  const module = createModuleShim();
  const self = { location: { href: chrome.runtime.getURL('background.js') } };
  runInNewContext(worker, { module, exports: module.exports, chrome, URL, crypto, TextEncoder, fetch, self });
  const call = (action: string, entry: object = item, sender: object = page(), expectedOwnerId?: string | null) =>
    module.exports.handleReading({ type: 'reading-tools', action, item: entry, expectedOwnerId }, sender);
  return { local, sync, call };
}

test('history starts off, removes URL secrets, serializes repeats and records saves once', async () => {
  const { local, call } = fixture();
  await call('record');
  assert.deepEqual(Object.keys(local), []);
  await call('enable', {}, popup);
  await Promise.all([call('record', item, page('/page#fragment')), call('record')]);
  await call('record', { ...item, translation: 'điều hành', saved: true });
  await call('record', { ...item, word: 'never-seen', saved: true });
  const { items } = await call('load');
  assert.equal(items.length, 1);
  assert.equal(items[0].url, 'https://reader.test/page');
  assert.equal(items[0].count, 2);
  assert.equal(items[0].saved, true);
  assert.equal(items[0].translation, 'điều hành', 'recap uses the meaning chosen at save time');
  await call('disable');
  await call('record');
  assert.equal((await call('load')).items[0].count, 2);
  assert(!JSON.stringify(local).includes('secret'));
});

test('article notes, lookup counts, saves and erasure stay isolated across queries without storing URL secrets', async () => {
  const { local, call } = fixture();
  const first = page('/page?secret=x#fragment');
  const second = page('/page?secret=y');
  await call('enable', {}, popup);
  await call('record', item, first);
  await call('sense', item, first);
  await call('record', item, second);
  await call('record', { ...item, translation: 'điều hành', saved: true }, second);
  assert.equal((await call('load', {}, second)).notes.length, 0);
  assert.equal((await call('load')).items.length, 0);
  const result = await call('load', {}, page('/page?secret=x'));
  assert.equal(result.items[0].count, 1);
  assert.equal(result.items[0].translation, item.translation);
  assert.equal(result.notes.length, 1);
  await assert.rejects(call('clear', {}, { ...first, url: second.url }), /Unsupported/);
  await call('clear', {}, second);
  const history = await call('history', {}, popup);
  assert.equal(history.items.length, 1);
  assert.equal(history.items[0].url, 'https://reader.test/page');
  assert.doesNotMatch(JSON.stringify(local), /secret|fragment/);
  assert.doesNotMatch(JSON.stringify([result, history]), /articleId|articleKey/);
  delete local['readingTools:guest'].items[0].articleId;
  assert.equal((await call('load', {}, first)).items.length, 0);
  assert.equal((await call('history', {}, popup)).items.length, 1);
});

test('notes preserve separate senses and examples even when history is cleared', async () => {
  const { call } = fixture();
  await call('sense');
  await call('sense');
  await call('sense', { ...item, translation: 'điều hành', context: 'They run a company.' });
  await call('example');
  assert.equal((await call('load')).notes.length, 3);
  assert.equal((await call('load', {}, page('/other'))).notes.length, 0);
  await call('enable');
  await call('record');
  await call('record', item, page('/other'));
  assert.equal((await call('clear')).items.length, 0);
  const result = await call('history', {}, popup);
  assert.equal(result.items.length, 1);
  assert.equal(result.notes.length, 3);
  assert.equal((await call('clear-notes', {}, popup)).notes.length, 0);
  await assert.rejects(call('example', { ...item, context: '' }), /Invalid/);
  await assert.rejects(call('sense', { ...item, translation: 'x'.repeat(2001) }), /Invalid/);
  await assert.rejects(call('sense', { ...item, sourceLanguage: 'bogus' }), /Invalid/);
});

test('reading history respects owner, page restrictions, incognito and library-only actions', async () => {
  const { local, sync, call } = fixture();
  await call('enable');
  await call('record');
  const panel = { ...popup, url: 'chrome-extension://unit/vocabulary.html', frameId: 0 };
  assert.equal((await call('history', {}, panel)).items.length, 1);
  await assert.rejects(call('history', {}, { ...panel, frameId: 1 }), /Unsupported/);
  await assert.rejects(call('history', {}, { ...panel, url: panel.url + '?route=settings' }), /Unsupported/);
  await assert.rejects(call('history'), /Unsupported/);
  await assert.rejects(call('load', {}, {}), /Unsupported/);
  await assert.rejects(call('load', {}, { id: 'unit' }), /Unsupported/);
  await assert.rejects(call('clear-notes'), /Unsupported/);
  await assert.rejects(call('history', {}, { ...popup, id: 'invalid' }), /Unsupported/);
  for (const sender of [
    { ...page(), id: 'different' },
    { ...page(), frameId: 1 },
    { ...page(), url: 'https://reader.test/wrong' },
  ]) {
    await assert.rejects(call('load', {}, sender), /Unsupported/);
  }
  const privatePage = { ...page(), tab: { ...page().tab, incognito: true } };
  const result = await call('clear', {}, privatePage);
  assert.equal(result.private, true);
  assert.equal(result.items.length, 0);
  assert.equal((await call('load')).items.length, 1);
  local.session = { userId: 'alice' };
  assert.equal((await call('load')).enabled, false);
  await call('sense');
  local.session = { userId: 'bob' };
  await assert.rejects(call('clear', {}, popup, 'alice'), /Account changed/);
  assert.equal((await call('history', {}, popup)).notes.length, 0);
  sync.siteRules = { blacklist: ['reader.test'], whitelist: [] };
  await assert.rejects(call('offline'), /Unsupported/);
  await assert.rejects(call('record'), /Unsupported/);
});

test('recent lookups and explicit notes enforce separate local limits', async () => {
  const { call } = fixture();
  await call('enable');
  for (let i = 0; i < 101; i++) {
    const entry = { ...item, word: 'term' + i, context: 'a'.repeat(500) };
    if (i < 51) await call('record', entry);
    await call('sense', entry);
  }
  const { items, notes } = await call('load');
  assert.equal(items.length, 50);
  assert.equal(notes.length, 100);
  assert.equal(items[0].word, 'term50');
  assert.equal(notes[99].word, 'term1');
  assert.equal(notes[0].context.length, 400);
});

test('offline saved words load packaged IPA lazily, retry a failed read and reuse the text without decompression', async () => {
  const requests: string[] = [];
  const { local, call } = fixture(async (url) => {
    requests.push(url.href);
    if (requests.length === 1) return new Response(null, { status: 404 });
    return new Response(readFileSync(resolve(import.meta.dirname, '../public', US_IPA_PATH), 'utf8'));
  });
  local.savedWords = [{ ...item, savedAt: 1, phonetic: '/saved/' }];
  assert.equal((await call('offline')).result.phonetic, '/saved/');
  assert.equal(requests.length, 0);
  local.savedWords = [{ ...item, savedAt: 1 }];
  const miss = (await call('offline')).result;
  assert.equal(miss.translation, item.translation);
  assert.equal(miss.phonetic, '');
  assert.equal((await call('offline')).result.phonetic, '/ˈɹən/');
  assert.equal((await call('offline', { ...item, word: 'running' })).result.phonetic, '/ˈɹənɪŋ/');
  assert.deepEqual(requests, Array(2).fill('chrome-extension://unit/' + US_IPA_PATH));
});

test('offline lookup excludes other owners, ambiguous matches, other language pairs and staged deletions', async () => {
  const { local, call } = fixture();
  const cached = { ...item, ownerId: 'alice', savedAt: 1, partOfSpeech: 'verb', id: '1' };
  local.session = { userId: 'alice' };
  local.wordCache = { userId: 'alice', terms: ['run'] };
  assert.equal((await call('offline')).result, null);
  delete local.session;
  local.wordCache = { userId: 'alice', words: [cached] };
  assert.equal((await call('offline')).result, null);
  local.session = { userId: 'alice' };
  assert.equal((await call('offline', { ...item, word: 'running' })).result.translation, item.translation);
  assert.equal((await call('offline', { ...item, targetLanguage: 'fr' })).result, null);
  local.pendingWordEdits = [{ ownerId: 'alice', editedAt: 2, id: '1', translation: 'sửa' }];
  assert.equal((await call('offline')).result.translation, 'sửa');
  local.savedWords = [{ ...cached, partOfSpeech: 'noun', id: '2' }];
  assert.equal((await call('offline')).result, null);
  local.savedWords = [];
  local.pendingUndoDeletions = [{ ownerId: 'alice', wordId: '1' }];
  assert.equal((await call('offline')).result, null);
  local.pendingUndoDeletions = [];
  local.pendingDeletions = [{ ownerId: 'alice', id: '1', deletedAt: 3 }];
  assert.equal((await call('offline')).result, null);
});

test('quick review blanks exact phrases and avoids unrelated translations or duplicate distractors', () => {
  const module = createModuleShim();
  runInNewContext(ui, { module, exports: module.exports });
  const { challenge } = module.exports;
  const entry = { ...item, word: 'put off', context: 'Put off or put off? Not put office.' };
  const { prompt, options } = challenge(entry, [
    entry,
    { ...item, word: 'another' },
    { ...item, word: 'other', translation: 'khác', sourceLanguage: 'vi' },
    { ...item, translation: 'điều hành' },
  ]);
  assert.equal(prompt, '_____ or _____? Not put office.');
  assert.equal(options.length, 2);
  assert(options.includes('run') && options.includes('put off'));
  assert.equal(challenge({ ...entry, context: 'none' }, []).prompt, entry.translation);
});
