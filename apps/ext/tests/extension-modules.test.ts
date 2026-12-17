import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildSync } from 'esbuild';

const __dirname = import.meta.dirname;
function loadShared() {
  const { outputFiles } = buildSync({
    entryPoints: [resolve(__dirname, '../../../packages/shared/src/index.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
  });
  const module = createModuleShim();
  new Function('module', 'exports', outputFiles[0].text)(module, module.exports);
  return module.exports;
}

const shared = loadShared();

test('site rules match only exact domains and their subdomains', () => {
  const { normalizeDomain, siteAllowed } = shared;
  assert.equal(normalizeDomain('HTTPS://Example.COM/lesson'), 'example.com');
  assert.equal(normalizeDomain('https://user:pass@example.com'), '');
  assert.equal(siteAllowed('a.example.com', 'whitelist', { whitelist: ['example.com'] }), true);
  assert.equal(siteAllowed('badexample.com', 'whitelist', { whitelist: ['example.com'] }), false);
  assert.equal(siteAllowed('a.example.com', 'blacklist', { blacklist: ['example.com'] }), false);
  assert.equal(siteAllowed('other.com', 'blacklist', { blacklist: ['example.com'] }), true);
});

test('page vocabulary matches exact Unicode terms and escapes punctuation', () => {
  const { wordsOnPage } = shared;
  const words = wordsOnPage(['minute', 'minutes', 'C++', '猫'], 'The minutes, C++ and 猫 appear here.');
  assert.deepEqual(Array.from(words), ['minutes', 'C++', '猫']);
  assert.deepEqual(Array.from(wordsOnPage(['日本語', '勉強', '本'], '私は日本語を勉強しています')), ['日本語', '勉強']);
  assert.deepEqual(Array.from(wordsOnPage(['learn'], 'We relearn daily')), []);
});

test('vocabulary decks keep stable, case insensitive unique names', () => {
  const { libraryDecks, deckOf, wordKey } = shared;
  const names = libraryDecks(
    ['My words', 'Travel', 'travel'],
    [{ deck: 'Lesson one' }, { deck: 'Travel' }, { deck: '' }],
  );
  assert.deepEqual(Array.from(names), ['My words', 'Travel', 'Lesson one']);
  assert.equal(deckOf({ deck: '' }), 'My words');
  assert.equal(wordKey('E\u0301cole'), wordKey('École'));
});

test('packaging rejects credential values present in a runtime asset', () => {
  const script = resolve(__dirname, '../scripts/package-extension.ts');
  assert.throws(
    () =>
      execFileSync(process.execPath, [script, '--dev'], {
        env: {
          ...process.env,
          VERCEL: '',
          EXTENSION_API_ORIGIN: 'http://localhost:3000',
          EXTENSION_API_TOKEN: 'VocaMori — Bilingual captions',
        },
        stdio: 'pipe',
      }),
    /Refusing to package possible credentials in manifest.json/,
  );
});

test('packaging rejects credentials in the API origin', () => {
  const script = resolve(__dirname, '../scripts/package-extension.ts');
  assert.throws(
    () =>
      execFileSync(process.execPath, [script], {
        env: { ...process.env, VERCEL: '', EXTENSION_API_ORIGIN: 'https://user:secret@api.example.test' },
        stdio: 'pipe',
      }),
    /EXTENSION_API_ORIGIN must be an origin/,
  );
});
