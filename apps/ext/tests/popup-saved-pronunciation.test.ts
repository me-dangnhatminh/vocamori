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
  const { savedWordText } = load('ui/sidepanel/saved', { document });
  const { matchesSavedWordQuery } = load('../../../packages/shared/src/vocabulary/search');
  const entry = { word: 'subtle', translation: 'tinh tế <script>', context: 'A subtle difference.' };
  const detail = savedWordText(entry);
  assert.equal(detail.word.textContent, 'subtle');
  assert.equal(detail.meaning.className, 'word-context word-translation');
  assert.equal(detail.meaning.textContent, 'tinh tế <script>');
  assert.equal(detail.context.textContent, '“A subtle difference.”');
  assert.equal(matchesSavedWordQuery(entry, 'TINH TẾ'), true);
  assert.equal(matchesSavedWordQuery(entry, 'missing'), false);
  assert.equal(savedWordText({ word: 'hello' }).context, null);
});

test('word playback uses the saved language and voice, with dictionary audio only after English voice failure', async () => {
  const spoken = [],
    played = [];
  class SpeechSynthesisUtterance {
    declare readonly text: string;
    constructor(text: string) {
      this.text = text;
    }
  }
  class Audio {
    declare readonly src: string;
    constructor(src: string) {
      this.src = src;
    }
    play() {
      played.push(this);
      return Promise.reject(new Error('offline'));
    }
  }
  const voices = [
    { name: 'Google UK English', lang: 'en-GB', localService: false },
    { name: 'Microsoft UK English', lang: 'en-GB', localService: false },
    { name: 'Local', lang: 'en-GB', localService: true },
  ];
  const window: Record<string, any> = {
    speechSynthesis: {
      getVoices: () => voices,
      speak: (utterance) => spoken.push(utterance),
    },
  };
  const { speakPronunciation } = load('features/dictionary/pronunciation', { window, SpeechSynthesisUtterance, Audio });
  const dictionary = { pronunciations: { US: { audio: 'us.mp3' }, UK: { audio: 'uk.mp3' } } };
  const settings = { pronunciationAccent: 'UK', voiceEngine: 'microsoft', speechRate: 0.75 };
  let unavailable = 0;
  const callbacks = {
    onError: () => {
      unavailable++;
    },
  };
  for (const language of ['ja', 'fr', 'vi']) {
    speakPronunciation('test', dictionary, language, settings, callbacks);
    spoken.at(-1).onerror();
  }
  assert.deepEqual(
    spoken.map((item) => item.lang),
    ['ja-JP', 'fr-FR', 'vi-VN'],
  );
  assert.equal(played.length, 0, 'English dictionary audio is not used for other languages');
  assert.equal(unavailable, 3);
  speakPronunciation('test', dictionary, 'en', settings, callbacks);
  assert.equal(spoken.at(-1).voice, voices[1]);
  assert.equal(spoken.at(-1).lang, 'en-GB');
  assert.equal(spoken.at(-1).rate, 0.75);
  assert.equal(played.length, 0);
  spoken.at(-1).onerror();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(played.length, 1);
  assert.equal(played[0].src, 'uk.mp3');
  assert.equal(played[0].playbackRate, 0.75);
  assert.equal(spoken.at(-1).voice, voices[2]);
  assert.equal(unavailable, 3);
  window.speechSynthesis = undefined;
  speakPronunciation('test', null, 'ja', settings, callbacks);
  assert.equal(unavailable, 4);
});

test('reading controls follow rate and accent changes, stop on a second press and ignore stale completion', () => {
  const spoken = [];
  const window = { speechSynthesis: { speak: (utterance) => spoken.push(utterance) } };
  const { createReadingAudio } = load('content/web/reading-audio', {
    window,
    SpeechSynthesisUtterance: class {
      declare readonly text: string;
      constructor(text: string) {
        this.text = text;
      }
    },
  });
  const settings = { pronunciationAccent: 'US', voiceEngine: 'auto', speechRate: 1 };
  const player = createReadingAudio(() => settings);
  const button = {
    title: 'Read selected text',
    setAttribute(name, value) {
      this[name] = value;
    },
  };
  player.play(button, 'put off', 'en', false);
  assert.equal(spoken[0].lang, 'en-US');
  assert.equal(button.title, 'Stop playback');
  player.play(button, 'put off', 'en', false);
  assert.equal(button.title, 'Read selected text');
  assert.equal(spoken.length, 1);
  settings.pronunciationAccent = 'UK';
  settings.speechRate = 1.25;
  player.play(button, 'They put off the meeting.', 'en', false);
  spoken[0].onend();
  assert.equal(button.title, 'Stop playback');
  assert.equal(spoken[1].lang, 'en-GB');
  assert.equal(spoken[1].rate, 1.25);
  spoken[1].onend();
  assert.equal(button.title, 'Read selected text');
});
