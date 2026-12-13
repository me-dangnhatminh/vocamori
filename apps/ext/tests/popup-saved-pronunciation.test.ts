import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';
import { runInNewContext } from 'node:vm';

const __dirname = import.meta.dirname;
function load(name, globals = {}) {
  const module = createModuleShim();
  const code = buildSync({
    entryPoints: [resolve(__dirname, `../src/${name}.ts`)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
  }).outputFiles[0].text;
  runInNewContext(code, { module, exports: module.exports, ...globals });
  return module.exports;
}

test('saved shelf renders word, safe translation and context and searches the meaning', () => {
  const document = {
    createElement(tag) {
      return {
        tag,
        textContent: '',
        className: '',
        children: [],
        append(...items) {
          this.children.push(...items);
        },
      };
    },
  };
  const { renderSavedWordDetails } = load('ui/popup/saved', { document });
  const { matchesSavedWordQuery } = load('../../../packages/shared/src/vocabulary/search');
  const entry = { word: 'subtle', translation: 'tinh tế <script>', context: 'A subtle difference.' };
  const detail = renderSavedWordDetails(entry, 'No example');
  assert.equal(detail.children[0].textContent, 'subtle');
  assert.equal(detail.children[1].className, 'word-meaning');
  assert.equal(detail.children[1].textContent, 'tinh tế <script>');
  assert.equal(detail.children[2].textContent, 'A subtle difference.');
  assert.equal(matchesSavedWordQuery(entry, 'TINH TẾ'), true);
  assert.equal(matchesSavedWordQuery(entry, 'missing'), false);
  assert.equal(renderSavedWordDetails({ word: 'hello' }, 'No example').children[1].textContent, 'No example');
});

test('pronunciation follows the saved source language and falls back when dictionary audio fails', async () => {
  const spoken = [],
    played = [];
  class SpeechSynthesisUtterance {
    declare text: string;
    constructor(text) {
      this.text = text;
    }
  }
  class Audio {
    constructor(url) {
      played.push(url);
    }
    play() {
      return Promise.reject(new Error('offline'));
    }
  }
  const window: Record<string, any> = { speechSynthesis: { speak: (utterance) => spoken.push(utterance) } };
  const { speakPronunciation } = load('features/dictionary/pronunciation', { window, SpeechSynthesisUtterance, Audio });
  const dictionary = { pronunciations: { US: { audio: 'dictionary.mp3' } } };
  for (const language of ['ja', 'fr', 'vi'])
    speakPronunciation('test', dictionary, language, 'US', () => assert.fail('speech is available'));
  assert.deepEqual(
    spoken.map((item) => item.lang),
    ['ja-JP', 'fr-FR', 'vi-VN'],
  );
  assert.equal(played.length, 0, 'English dictionary audio is not used for other languages');
  speakPronunciation('test', dictionary, 'en', 'UK', () => assert.fail('speech is available'));
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(played.length, 1);
  assert.equal(spoken.at(-1).lang, 'en-GB');
  window.speechSynthesis = undefined;
  let unavailable = false;
  speakPronunciation('test', null, 'ja', 'US', () => {
    unavailable = true;
  });
  assert.equal(unavailable, true);
});
