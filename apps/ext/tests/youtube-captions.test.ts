import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';
import { currentFlow, flowPatch, flows } from '../src/content/youtube/caption-options.ts';
import { createWordFill } from '../src/content/youtube/word-fill.ts';
import { DEFAULT_PREFERENCES, segmentCaptionTokens, sanitizePreferenceSettings } from '@vocamori/shared';
import {
  practiceExcerpt,
  splitDraft,
  indexTerms,
  readingProgress,
  selectedPhrase,
} from '../src/content/youtube/study-model.ts';
import { captionIndex } from '../src/content/youtube/word-index.ts';
import {
  createTranslationBuffer,
  withNeighbors,
  type CaptionRequest,
} from '../src/content/youtube/translation-buffer.ts';

const base: CaptionRequest = { source: 'line 0', sourceLanguage: 'en', language: 'vi', engine: 'google' };
const lines = Array.from({ length: 20 }, (_, i) => ({ source: 'line ' + i, time: i * 3, end: i * 3 + 3 }));
test('timed translations share in-flight work, prioritize the foreground and discard stale work on seek', () => {
  const sent: string[] = [];
  const pending = new Map<string, (response: any) => void>();
  const buffer = createTranslationBuffer((request, done) => {
    sent.push(request.source);
    pending.set(request.source, done);
  });
  const shown: string[] = [];
  const display = (response) => shown.push(response.translation);
  buffer.prepare(lines, 0, 0, 1, base);
  assert.deepEqual(sent, ['line 1', 'line 2']);
  buffer.present({ ...base, source: 'line 1' }, display);
  pending.get('line 2')!({ translation: 'second' });
  assert.deepEqual(shown, []);
  pending.get('line 1')!({ translation: 'first' });
  buffer.present({ ...base, source: 'line 1' }, display);
  assert.deepEqual(shown, ['first', 'first']);
  assert.equal(sent.length, 2);
  buffer.prepare(lines, 2, 6, 1, base);
  buffer.interrupt();
  buffer.present({ ...base, source: 'line 17' }, display);
  pending.get('line 3')!({ translation: 'late' });
  assert.equal(sent.at(-1), 'line 17');
  buffer.reset();
  pending.get('line 17')!({ translation: 'old video' });
  assert.deepEqual(shown, ['first', 'first']);
});
test('ahead window follows playback rate, stops on failure and bounds context for SiliconFlow', () => {
  const sent: string[] = [];
  const buffer = createTranslationBuffer((request, done) => {
    sent.push(request.source);
    done({ translation: 'ok' });
  });
  buffer.prepare(lines, 0, 0, 1, base);
  assert.equal(sent.length, 5);
  buffer.prepare(lines, 0, 0, 2, base);
  assert.equal(sent.length, 10);
  let failed = 0;
  const broken = createTranslationBuffer((_, done) => {
    failed++;
    done({ error: 'quota' });
  });
  broken.prepare(lines, 0, 0, 1, base);
  broken.prepare(lines, 1, 3, 1, base);
  assert.equal(failed, 1);
  broken.present(base, () => {});
  assert.equal(failed, 2);
  assert.equal(withNeighbors(base, lines, 1).context, undefined);
  assert.equal(
    withNeighbors({ ...base, engine: 'siliconflow', source: 'line 1' }, lines, 1).context,
    'line 0 line 1 line 2',
  );
});
test('saved terms match whole words, opt-in variants and the longest contiguous phrase in a 10k library', () => {
  const groups = Array.from({ length: 10000 }, (_, i) => ['sample' + String.fromCodePoint(0x4e00 + i)]);
  groups.push(['run', 'ran'], ['out of'], ['out of time'], ['it’s']);
  const tokens = segmentCaptionTokens("RAN out of time, running out, of it's", 'en');
  const matches = captionIndex(groups, 'en', true, true)(tokens);
  assert.deepEqual([...matches.values()], ['RAN', 'out of time', 'out of time', 'out of time', "it's"]);
  assert.deepEqual([...captionIndex(groups.slice(-4), 'en', false, false)(tokens).values()], ["it's"]);
  const cjk = segmentCaptionTokens('日本語', 'ja');
  assert.equal(captionIndex([['日本語']], 'ja', true, true)(cjk).size, cjk.filter((t) => t.isWord).length);
});
test('caption settings validate presets and reject unknown values', () => {
  const fields = {
    youtubeDisplay: 'listen',
    youtubeHover: 'saved',
    youtubePause: true,
    youtubeHighlights: false,
    youtubeForms: false,
    youtubePhrases: true,
    youtubeBuffer: true,
  };
  assert.deepEqual(sanitizePreferenceSettings(fields), fields);
  for (const invalid of [
    { youtubeDisplay: 'invalid' },
    { youtubeInk: 'url(example)' },
    { youtubeHover: true },
    { youtubePause: 'false' },
  ])
    assert.equal(sanitizePreferenceSettings(invalid), null);
});
test('Karaoke defaults to mint and every caption choice round trips without changing ink', () => {
  assert.equal(currentFlow(DEFAULT_PREFERENCES), 'karaoke');
  assert.equal(DEFAULT_PREFERENCES.youtubeInk, 'mint');
  for (const mode of flows) {
    const patch = { youtubeInk: 'rose' as const, ...flowPatch(mode) };
    assert.deepEqual(sanitizePreferenceSettings(patch), patch);
    assert.equal(currentFlow({ ...DEFAULT_PREFERENCES, ...patch }), mode);
    assert.equal(patch.youtubeInk, 'rose');
  }
  assert.equal(currentFlow({ ...DEFAULT_PREFERENCES, youtubeDisplay: 'full' }), 'full');
});

test('Karaoke fills a partial word by length, rewinds and supports word, line and static display', () => {
  const fill: string[] = [];
  const words = ['go', 'home'].map(
    (textContent, i) =>
      ({
        textContent,
        style: {
          setProperty: (name: string, value: string) => {
            assert.equal(name, '--read');
            fill[i] = value;
          },
        },
      }) as unknown as HTMLElement,
  );
  const paint = createWordFill(words);
  paint(readingProgress(15, 10, 16), 'progress');
  assert.deepEqual(fill, ['100%', '75%']);
  paint(readingProgress(11, 10, 16), 'progress');
  assert.deepEqual(fill, ['50%', '0%']);
  paint(1, 'word');
  assert.deepEqual(fill, ['0%', '100%']);
  paint(0, 'line');
  assert.deepEqual(fill, ['100%', '100%']);
  paint(1, 'off');
  assert.deepEqual(fill, ['0%', '0%']);
});

const bundle = buildSync({
  stdin: {
    contents: `import {createWordHover} from './word-hover';import {createTranslationBuffer} from './translation-buffer';Object.assign(globalThis,{createWordHover,createTranslationBuffer});`,
    resolveDir: resolve(import.meta.dirname, '../src/content/youtube'),
  },
  bundle: true,
  write: false,
  platform: 'browser',
}).outputFiles[0].text;
function clock() {
  const timers = new Map<number, { fn: () => void; at: number }>();
  let now = 0,
    id = 0;
  const advance = (delta: number) => {
    now += delta;
    for (const [k, v] of timers)
      if (v.at <= now) {
        timers.delete(k);
        v.fn();
      }
  };
  const calls: any[] = [];
  const world: any = {
    chrome: {
      runtime: {
        sendMessage: (message, respond) => {
          calls.push({ message, respond });
        },
      },
    },
    Date: { now: () => now },
    setTimeout: (fn, delay) => {
      timers.set(++id, { fn, at: now + delay });
      return id;
    },
    clearTimeout: (k) => timers.delete(k),
    document: { createElement: () => ({ append() {}, addEventListener() {} }) },
  };
  runInNewContext(bundle, world);
  return { world, advance, calls };
}
test('rolling captions debounce incremental updates without indefinitely delaying speech', () => {
  const { world, advance } = clock();
  const sent: string[] = [];
  const buffer = world.createTranslationBuffer((r, done) => {
    sent.push(r.source);
    done({ translation: 'ok' });
  });
  for (let i = 0; i < 7; i++) {
    buffer.present({ ...base, source: lines[i].source }, () => {}, true);
    advance(100);
  }
  assert.deepEqual(sent, ['line 6']);
  buffer.present(base, () => {}, true);
  buffer.interrupt();
  advance(200);
  assert.equal(sent.length, 1);
});
test('hover resumes only its own pause, ignores brief crossings and suppresses late quick lookups', () => {
  const { world, advance, calls } = clock();
  const video = {
    paused: false,
    pause() {
      this.paused = true;
    },
    play() {
      this.paused = false;
    },
  };
  const hover = world.createWordHover(
    {},
    {
      current: () => video,
      options: () => ({ youtubePause: true, youtubeHover: 'saved' }),
      pair: () => ({ sourceLanguage: 'en', targetLanguage: 'vi' }),
    },
  );
  const enter = () => hover.enter({}, 'run', 'We run', true);
  enter();
  advance(260);
  hover.leave();
  advance(220);
  assert.equal(video.paused, false);
  assert.equal(calls.length, 0);
  enter();
  advance(300);
  assert.equal(video.paused, true);
  advance(100);
  assert.equal(calls[0].message.action, 'offline');
  hover.leave();
  advance(190);
  assert.equal(video.paused, true);
  advance(10);
  assert.equal(video.paused, false);
  calls[0].respond({ result: { translation: 'late' } });
  assert.equal(hover.tip.hidden, true);
  video.pause();
  enter();
  advance(350);
  hover.leave();
  advance(200);
  assert.equal(video.paused, true);
  video.play();
  enter();
  advance(350);
  hover.cancel();
  advance(250);
  assert.equal(video.paused, true);
});

test('caption hover reads the word only on request and releases its audio on exit', () => {
  const { world, advance, calls } = clock();
  const spoken = [];
  let playing = false;
  world.window = {
    speechSynthesis: {
      speak(utterance) {
        spoken.push(utterance);
        playing = true;
      },
      cancel() {
        playing = false;
      },
    },
  };
  world.SpeechSynthesisUtterance = class {
    declare readonly text: string;
    constructor(text: string) {
      this.text = text;
    }
  };
  world.document.createTextNode = (text) => ({ textContent: text });
  world.document.createElement = () => ({
    dataset: {},
    prepend(item) {
      this.children.unshift(item);
    },
    replaceChildren(...items) {
      this.children = items;
    },
    setAttribute(name, value) {
      this[name] = value;
    },
    style: {},
    children: [],
    append(...items) {
      this.children.push(...items);
    },
    addEventListener() {},
  });
  const video = { paused: true };
  const host = { getBoundingClientRect: () => ({ top: 0, left: 0, width: 500, height: 300 }) };
  const hover = world.createWordHover(host, {
    current: () => video,
    options: () => ({ youtubeHover: 'all', pronunciationAccent: 'UK', speechRate: 0.75 }),
    pair: () => ({ sourceLanguage: 'en', targetLanguage: 'vi' }),
  });
  hover.enter(host, 'light', 'Turn on the light.', false);
  advance(400);
  calls[0].respond({ translation: 'ánh sáng' });
  assert.equal(spoken.length, 0);
  assert.equal(hover.tip.children[0].className, 'hover-header');
  assert.equal(hover.tip.children[1].className, 'word-peek');
  const listen = hover.tip.children[0].children[0].children[1].children[1];
  assert.equal(listen['aria-label'], 'Listen');
  listen.onclick({ stopPropagation() {} });
  assert.equal(spoken[0].text, 'light');
  assert.equal(spoken[0].lang, 'en-GB');
  assert.equal(spoken[0].rate, 0.75);
  assert.equal(playing, true);
  hover.leave();
  advance(200);
  assert.equal(playing, false);
  assert.equal(listen.onclick, null);
});

test('caption drags preserve phrase order and respect punctuation and sentence boundaries', () => {
  const tokens = segmentCaptionTokens('I ran into an old friend, yesterday.', 'en');
  const ix = (text: string) => tokens.findIndex((token) => token.text === text);
  assert.equal(selectedPhrase(tokens, ix('ran'), ix('into'), 'en'), 'ran into');
  assert.equal(selectedPhrase(tokens, ix('friend'), ix('old'), 'en'), 'old friend');
  assert.equal(selectedPhrase(tokens, ix('friend'), ix('yesterday'), 'en'), undefined);
  assert.equal(selectedPhrase(tokens, ix('I'), ix('ran'), 'en'), undefined);
  assert.equal(selectedPhrase(tokens, ix('ran'), ix('ran'), 'en'), undefined);
});

test('switching to boxes keeps skipped words and extra text in the draft', () => {
  assert.deepEqual(splitDraft('A  long sentence', 3), ['A', '', 'long sentence']);
  assert.deepEqual(splitDraft('A\nB', 3), ['A', 'B', '']);
});

test('study guide follows media time when paused or rewound and keeps the fill bounded', () => {
  assert.deepEqual(
    [1, 3, 5, 8, 4].map((t) => readingProgress(t, 3, 7)),
    [0, 0, 0.5, 1, 0.25],
  );
  assert.equal(readingProgress(10, 5, 5), 0);
});

test('vocabulary counts distinct cues and keeps saved phrase boundaries and timestamps', () => {
  const cues = ['Wait, wait!', 'Wait here. Look up, look up.', 'Look up.'].map((source, time) => ({
    source,
    time,
    translation: '',
  }));
  const match = captionIndex([['look up']], 'en', true, true);
  assert.deepEqual([...indexTerms(cues, 'en', match, true)], [['look up', [cues[1], cues[2]]]]);
  assert.deepEqual(indexTerms(cues, 'en', match, false).get('wait'), [cues[0], cues[1]]);
});

test('a phrase replay includes context, stays inside its timed sentence and falls back to full live CC', () => {
  const cue = {
    time: 15,
    end: 24,
    source: 'I met an old friend at the station',
    translation: '',
    fromTranscript: true,
  };
  const words = cue.source.split(' ');
  const clip = practiceExcerpt(cue, words, 3);
  assert.ok(clip.time > cue.time && clip.end! < cue.end && clip.end! > clip.time);
  assert.equal(practiceExcerpt(cue, words, 0).time, cue.time);
  assert.equal(practiceExcerpt(cue, words, words.length - 1).end, cue.end);
  const live = { ...cue, fromTranscript: false };
  assert.equal(practiceExcerpt(live, words, 1), live);
});
