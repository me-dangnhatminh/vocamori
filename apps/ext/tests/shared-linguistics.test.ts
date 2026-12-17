import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';

const __dirname = import.meta.dirname;
const root = resolve(__dirname, '../../..');
function loadModule(path) {
  const bundled = buildSync({
    entryPoints: [resolve(root, path)],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
    define: { __VOCAMORI_API_ORIGIN__: '"http://localhost:3000"' },
  }).outputFiles[0].text;
  const module = createModuleShim();
  new Function('module', 'exports', bundled)(module, module.exports);
  return module.exports;
}

const shared = loadModule('packages/shared/src/index.ts');

test('dictionary candidates and sentence analysis use the same English stems', () => {
  assert.deepEqual(shared.deriveLemmaCandidates('running'), ['running', 'runn', 'runne', 'run']);
  assert.ok(shared.deriveLemmaCandidates('stopped').includes('stop'));
  assert.ok(shared.deriveLemmaCandidates('cars').includes('car'));
  assert.equal(shared.lemmatizeEnglishWord('running'), 'run');
  assert.equal(shared.lemmatizeEnglishWord('stopped'), 'stop');
  assert.equal(shared.lemmatizeEnglishWord('cars'), 'car');
  const analysis = shared.analyzeSourceText('Running and stopped cars were nearby.');
  assert.equal(analysis.keyTerms.find((term) => term.word === 'Running')?.lemma, 'run');
  assert.equal(analysis.keyTerms.find((term) => term.word === 'stopped')?.lemma, 'stop');
  assert.ok(Array.isArray(analysis.grammarPatterns));
});

test('legacy settings migration preserves current Deck values and drops old keys', () => {
  assert.deepEqual(shared.normalizeLegacyDeckSettings({ vocabularyBooks: ['Old'], activeDesk: 'Desk' }), {
    vocabularyDecks: ['Old'],
    activeDeck: 'Desk',
  });
  assert.deepEqual(
    shared.normalizeLegacyDeckSettings({
      vocabularyDecks: [],
      vocabularyBooks: ['Old'],
      activeDeck: 'New',
      activeBook: 'Old',
    }),
    { vocabularyDecks: [], activeDeck: 'New' },
  );
});

test('speech locales cover every supported language', () => {
  for (const language of shared.SUPPORTED_LANGUAGES) {
    assert.match(shared.resolveSpeechLocale(language.code), new RegExp(`^${language.code}-`, 'i'));
  }
  assert.equal(shared.resolveSpeechLocale(), 'en-US');
});

test('Web and extension return the same analysis for a local identity translation', async () => {
  const web = loadModule('apps/web/src/features/translation/server.ts');
  const extension = loadModule('apps/ext/src/features/translation/background.ts');
  const text = 'Running and stopped cars were nearby.';
  const request = new Request('http://localhost/api/translate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, sourceLanguage: 'en', targetLanguage: 'en' }),
  });
  const response = await web.handleTranslationRequest(request);
  const webResult = await response.json();
  const extensionResult = await extension
    .createTranslationService()
    .translateSelection({ text, sourceLanguage: 'en', language: 'en' }, { tab: { url: 'https://example.com' } });
  assert.equal(response.status, 200);
  assert.deepEqual(webResult.analysis, shared.analyzeSourceText(text));
  assert.deepEqual(extensionResult.analysis, webResult.analysis);
  assert.equal(shared.normalizeTranslationEngine('MICROSOFT'), 'microsoft');
  assert.equal(shared.normalizeTranslationEngine('unknown'), 'google');
});
