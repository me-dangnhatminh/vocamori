import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const __dirname = import.meta.dirname;
const root = resolve(__dirname, '..');
const source = buildSync({
  entryPoints: [resolve(root, 'src/features/vocabulary/save-decks.ts')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  define: { __VOCAMORI_API_ORIGIN__: '"https://vocamori.test"' },
}).outputFiles[0].text;

test('the last Deck selection wins even when earlier Deck requests finish late', async () => {
  const local: Record<string, any> = {
    session: { userId: 'reader', accessToken: 'token', refreshToken: 'refresh', expiresAt: 9999999999 },
  };
  const sync: Record<string, any> = {};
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
    remove: async () => {},
  });
  const chrome = {
    runtime: { id: 'test', getURL: (path) => `chrome-extension://test/${path}` },
    storage: { local: area(local), sync: area(sync) },
  };
  const reads = [];
  const patches = [];
  const fetch = async (url, options: Record<string, any> = {}) => {
    if (url.endsWith('/api/decks'))
      return new Promise<any>((resolve) =>
        reads.push(() =>
          resolve({ ok: true, json: async () => ({ decks: [{ name: 'Deck B' }, { name: 'Deck C' }] }) }),
        ),
      );
    const patch = JSON.parse(options.body);
    patches.push(patch);
    return { ok: true, json: async () => ({ settings: patch }) };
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
  const sender = { id: 'test', url: 'chrome-extension://test/popup.html' };
  const first = shim.exports.handleSaveDecks({ type: 'select-save-deck', deck: 'Deck B' }, sender);
  const second = shim.exports.handleSaveDecks({ type: 'select-save-deck', deck: 'Deck C' }, sender);
  while (reads.length < 2) await new Promise<void>((resolve) => setImmediate(resolve));
  reads[1]();
  await second;
  reads[0]();
  await first;
  assert.equal(sync.activeDeck, 'Deck C');
  assert.equal(local.preferencesCache.settings.activeDeck, 'Deck C');
  assert.equal(patches.at(-1).activeDeck, 'Deck C');
});

test('a delayed preference response cannot replace a more recent Deck selection', async () => {
  const local: Record<string, any> = {
    session: { userId: 'reader', accessToken: 'token', refreshToken: 'refresh', expiresAt: 9999999999 },
  };
  const sync: Record<string, any> = {},
    writes = [],
    patches = [];
  const area = (state, name) => ({
    get: async (query) =>
      typeof query === 'string'
        ? { [query]: state[query] }
        : Array.isArray(query)
          ? Object.fromEntries(query.map((key) => [key, state[key]]))
          : Object.fromEntries(Object.entries(query || {}).map(([key, fallback]) => [key, state[key] ?? fallback])),
    set: async (values) => {
      if (name === 'sync' && values.activeDeck) writes.push(values.activeDeck);
      Object.assign(state, values);
    },
    remove: async () => {},
  });
  const chrome = {
    runtime: { id: 'test', getURL: (path) => `chrome-extension://test/${path}` },
    storage: { local: area(local, 'local'), sync: area(sync, 'sync') },
  };
  let releaseFirst;
  const fetch = async (url, options: Record<string, any> = {}) => {
    if (url.endsWith('/api/decks'))
      return { ok: true, json: async () => ({ decks: [{ name: 'Deck B' }, { name: 'Deck C' }] }) };
    const patch = JSON.parse(options.body);
    patches.push(patch.activeDeck);
    if (patch.activeDeck === 'Deck B')
      await new Promise<any>((resolve) => {
        releaseFirst = resolve;
      });
    return { ok: true, json: async () => ({ settings: patch }) };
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
  const sender = { id: 'test', url: 'chrome-extension://test/popup.html' };
  const first = shim.exports.handleSaveDecks({ type: 'select-save-deck', deck: 'Deck B' }, sender);
  while (!releaseFirst) await new Promise<void>((resolve) => setImmediate(resolve));
  const second = shim.exports.handleSaveDecks({ type: 'select-save-deck', deck: 'Deck C' }, sender);
  while (sync.activeDeck !== 'Deck C') await new Promise<void>((resolve) => setImmediate(resolve));
  releaseFirst();
  await Promise.all([first, second]);
  assert.equal(sync.activeDeck, 'Deck C');
  assert.deepEqual(patches, ['Deck B', 'Deck C']);
  assert.equal(
    writes.slice(writes.indexOf('Deck C')).includes('Deck B'),
    false,
    'The old response must not restore Deck B',
  );
  assert.equal(local.preferencesCache.settings.activeDeck, 'Deck C');
});
