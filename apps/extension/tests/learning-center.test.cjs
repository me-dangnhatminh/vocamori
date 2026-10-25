const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { transformSync } = require("esbuild");
const { resolve } = require("node:path");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");

const root = resolve(__dirname, "../../..");
const bundled = buildSync({
  entryPoints: [resolve(root, "packages/shared/src/index.ts")],
  bundle: true, format: "cjs", platform: "node", write: false,
}).outputFiles[0].text;
const moduleShim = { exports: {} };
runInNewContext(bundled, { module: moduleShim, exports: moduleShim.exports, Set, Math, Array, Number });
const { evaluateDictationAttempt, evaluateShadowingAttempt } = moduleShim.exports;

function loadWebUtility(path) {
  const output = buildSync({
    entryPoints: [resolve(root, "apps/web/src/features/learning-center", path)],
    bundle: true, format: "cjs", platform: "node", write: false,
  }).outputFiles[0].text;
  const shim = { exports: {} };
  runInNewContext(output, { module: shim, exports: shim.exports, URL, Date, Number, String });
  return shim.exports;
}

test("stored session validation and expiry refresh are deterministic", () => {
  const { parseStoredSession, sessionNeedsRefresh } = loadWebUtility("session.ts");
  const valid = { accessToken: "access", refreshToken: "refresh", userId: "user", email: "u@example.com", expiresAt: 200 };
  assert.equal(parseStoredSession(JSON.stringify({ ...valid, refreshToken: null })), null);
  assert.equal(parseStoredSession("{"), null);
  assert.equal(parseStoredSession(JSON.stringify(valid)).userId, "user");
  assert.equal(sessionNeedsRefresh(valid, 139), false);
  assert.equal(sessionNeedsRefresh(valid, 140), true);
});

test("YouTube lesson launcher accepts only real video IDs on allowed hosts", () => {
  const { youtubeWatchUrl } = loadWebUtility("youtube.ts");
  const canonical = "https://www.youtube.com/watch?v=abcdefghijk";
  assert.equal(youtubeWatchUrl("abcdefghijk"), canonical);
  assert.equal(youtubeWatchUrl("https://youtu.be/abcdefghijk?t=42"), canonical);
  assert.equal(youtubeWatchUrl("https://www.youtube.com/shorts/abcdefghijk"), canonical);
  assert.equal(youtubeWatchUrl("https://youtube.com.evil.test/watch?v=abcdefghijk"), null);
  assert.equal(youtubeWatchUrl("javascript:alert(1)"), null);
});

test("active recall masks only the saved whole word in its real context", () => {
  const { maskWordInContext } = loadWebUtility("recall.ts");
  assert.equal(maskWordInContext("learn", "We learn, then relearn."), "We _____, then relearn.");
  assert.equal(maskWordInContext("learn", "We relearn daily."), null);
});

test("user-provided SRT/VTT captions are parsed and selected by video time", () => {
  const { parseUserCaptions, cueIndexAtTime } = loadWebUtility("captions.ts");
  const cues = parseUserCaptions("WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHello there.\n\n00:00:02.500 --> 00:00:04.000\nHow are you?");
  assert.equal(cues.length, 2);
  assert.equal(cueIndexAtTime(cues, 2000), 0);
  assert.equal(cueIndexAtTime(cues, 2700), 1, "latest overlapping cue wins");
  assert.equal(cueIndexAtTime(cues, 4500), -1);
  assert.equal(parseUserCaptions("1\n00:00:01,000 --> 00:00:02,000\nListen.")[0].startMs, 1000);
  assert.throws(() => parseUserCaptions("1\n00:00:03,000 --> 00:00:02,000\nInvalid"), /Invalid caption/);
  assert.throws(() => parseUserCaptions("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nValid\n\nBroken cue"), /Invalid caption/);
});

test("subtitle preferences accept only modes, languages and speeds the player supports", () => {
  const source = readFileSync(resolve(root, "apps/web/src/features/preferences/server.ts"), "utf8");
  const compiled = transformSync(source, { loader: "ts", format: "cjs" }).code;
  const shim = { exports: {} };
  runInNewContext(compiled, {
    module: shim, exports: shim.exports,
    require: name => name === "@lingora/shared" ? moduleShim.exports : { userClient: () => null },
    Set, Object, Number,
  });
  const { sanitizeSettings } = shim.exports;
  assert.equal(sanitizeSettings({ subtitleSpeed: 0.7 }), null);
  assert.equal(sanitizeSettings({ subtitleMode: "not-a-mode" }), null);
  assert.equal(sanitizeSettings({ subtitleSecondaryLanguage: "unsupported" }), null);
  assert.equal(sanitizeSettings({ subtitleSpeed: 0.75, subtitleMode: "multilingual", subtitleSecondaryLanguage: "ja" }).subtitleSpeed, 0.75);
});

test("caption sentence saving uses the YouTube sender URL and validates the cue", async () => {
  const source = readFileSync(resolve(root, "apps/extension/src/features/learning-center/background.ts"), "utf8");
  const compiled = transformSync(source, { loader: "ts", format: "cjs" }).code;
  const calls = [];
  const shim = { exports: {} };
  runInNewContext(compiled, {
    module: shim, exports: shim.exports,
    require: () => ({ apiRequest: async (...args) => { calls.push(args); return { sentence: { id: "saved" } }; } }),
    crypto: { randomUUID: () => "00000000-0000-4000-8000-000000000001" },
  });
  const message = { sourceText: "  A useful sentence. ", translatedText: "Một câu hữu ích.",
    sourceLanguage: "en", targetLanguage: "vi", timestampMs: 12000 };
  await assert.rejects(shim.exports.saveCaptionSentence(message, { tab: { url: "https://evil.test/" } }), /Invalid caption/);
  await shim.exports.saveCaptionSentence(message, { tab: { url: "https://www.youtube.com/watch?v=abcdefghijk" } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "/api/sentences");
  assert.equal(calls[0][2], true);
  assert.equal(JSON.parse(calls[0][1].body).sourceUrl, "https://www.youtube.com/watch?v=abcdefghijk");
});

test("dictation rejects extra words and keeps alignment after an insertion", () => {
  const result = evaluateDictationAttempt("We learn together.", "We really learn together");
  assert.equal(result.isExactMatch, false);
  assert.ok(result.accuracyScore < 100);
  assert.deepEqual(Array.from(result.tokens, token => token.status),
    ["correct", "extra", "correct", "correct"]);
});

test("dictation does not count an empty cue or answer as a perfect match", () => {
  assert.equal(evaluateDictationAttempt("", "").isExactMatch, false);
  assert.equal(evaluateDictationAttempt("Listen carefully", "").accuracyScore, 0);
});

test("shadowing transcript matching penalizes added words", () => {
  const exact = evaluateShadowingAttempt("Speak clearly", "Speak clearly");
  const extra = evaluateShadowingAttempt("Speak clearly", "Speak clearly nonsense");
  assert.equal(exact.overallScore, 100);
  assert.ok(extra.overallScore < exact.overallScore);
  assert.ok(extra.tokens.some(token => token.status === "extra"));
});

class Element {
  constructor() {
    this.children = [];
    this.listeners = {};
    this.style = {};
    this.classes = new Set();
    this.classList = {
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
      contains: name => this.classes.has(name),
    };
  }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
  get className() { return [...this.classes].join(" "); }
  append(...children) { this.children.push(...children); }
  attachShadow() { this.shadowRoot = new Element(); return this.shadowRoot; }
  replaceChildren(...children) { this.children = children; }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  setAttribute(name, value) { this[name] = value; }
  set textContent(value) { this._text = value; this.children = []; }
  get textContent() { return this._text ?? this.children.map(child => child.textContent).join(""); }
}

function startCaptionFixture() {
  const script = buildSync({
    stdin: { contents: 'import { startYoutubeContent } from "./src/content/youtube.js"; startYoutubeContent();', resolveDir: resolve(root, "apps/extension") },
    bundle: true, write: false, format: "iife", platform: "browser",
  }).outputFiles[0].text;
  const documentElement = new Element();
  const video = { currentTime: 12, playbackRate: 1, play() {}, pause() {} };
  const messages = [];
  const changes = [];
  let storageListener;
  const document = {
    documentElement,
    createElement: () => new Element(),
    createTextNode: text => ({ textContent: text }),
    querySelector: selector => selector === "video" ? video : null,
    querySelectorAll: () => [{ textContent: "We learn together" }],
    addEventListener() {},
  };
  const chrome = {
    storage: {
      sync: {
        get: (defaults, callback) => callback(defaults),
        set: value => { changes.push(value); return Promise.resolve(); },
      },
      onChanged: { addListener: listener => { storageListener = listener; } },
    },
    runtime: {
      sendMessage: (message, callback) => {
        messages.push(message);
        if (callback) callback({ translation: message.language === "ja" ? "一緒に学びます" : "Chúng ta học cùng nhau" });
      },
    },
  };
  const window = {}; window.top = window;
  runInNewContext(script, {
    window, document, chrome, MutationObserver: class { observe() {} },
    requestAnimationFrame: callback => callback(), setTimeout: () => 0,
  });
  const host = documentElement.children.find(child => child.id === "trancy-extension-root");
  return { host, messages, changes, video, storageListener };
}

test("switching a displayed cue to multilingual fetches its second translation", () => {
  const { host, messages } = startCaptionFixture();
  const hud = host.shadowRoot.children[2];
  const languageButton = hud.children[4];
  languageButton.listeners.click();
  assert.equal(messages.filter(message => message.type === "translate-caption" && message.language === "ja").length, 1);
  assert.match(host.shadowRoot.children[1].children[1].textContent, /一緒に学びます/);
});

test("restoring playback speed does not write it back to storage", () => {
  const { changes, storageListener, video } = startCaptionFixture();
  storageListener({ subtitleSpeed: { newValue: 0.75 } }, "sync");
  assert.equal(video.playbackRate, 0.75);
  assert.deepEqual(changes, []);
});

test("dictation hides both subtitle answers until the learner leaves practice", () => {
  const { host } = startCaptionFixture();
  const box = host.shadowRoot.children[1];
  const dictationButton = host.shadowRoot.children[2].children[8];
  dictationButton.listeners.click();
  assert.equal(box.children[0].classList.contains("hidden-line"), true);
  assert.equal(box.children[1].classList.contains("hidden-line"), true);
  dictationButton.listeners.click();
  assert.equal(box.children[0].classList.contains("hidden-line"), false);
  assert.equal(box.children[1].classList.contains("hidden-line"), false);
});

test("saving a visible YouTube caption sends its context and timestamp", () => {
  const { host, messages } = startCaptionFixture();
  host.shadowRoot.children[2].children[10].listeners.click();
  const save = messages.at(-1);
  assert.equal(save.type, "save-caption-sentence");
  assert.equal(save.sourceText, "We learn together");
  assert.equal(save.timestampMs, 12000);
});
