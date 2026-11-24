const { test } = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const { runInNewContext } = require("node:vm");
const { buildSync } = require("esbuild");
const { resolve } = require("node:path");
const { renderUiMarkup } = require("./render-ui-markup.cjs");

const root = resolve(__dirname, "..");
const fixtureEntrypoints = {
  "background.js": ["src/background/index.ts", "startBackground"],
  "content.js": ["src/content/youtube.ts", "startYoutubeContent"],
  "web-content.js": ["src/content/web.ts", "startWebContent"],
};
const fixtures = new Map();
function readExtension(name) {
  if (fixtureEntrypoints[name]) {
    if (!fixtures.has(name)) {
      const [file, start] = fixtureEntrypoints[name];
      const { outputFiles } = buildSync({
        stdin: { contents: `import { ${start} } from "./${file}"; ${start}();`, resolveDir: root },
        bundle: true, write: false, format: "iife", platform: "browser", target: "chrome116",
        define: { __LINGORA_API_ORIGIN__: '"http://localhost:3000"' },
      });
      fixtures.set(name, outputFiles[0].text);
    }
    return fixtures.get(name);
  }
  if (name === "manifest.json") return readFileSync(`${root}/.output/chrome-mv3/manifest.json`, "utf8");
  if (name === "popup.html" || name === "vocabulary.html") {
    const entry = name === "popup.html" ? "popup" : "vocabulary.sidepanel";
    const html = readFileSync(`${root}/entrypoints/${entry}/index.html`, "utf8");
    return html.replace(
      '<div id="root"></div>',
      `<div id="root">${renderUiMarkup(name)}</div>`,
    );
  }
  if (name === "popup.js" || name === "vocabulary.js") {
    return readFileSync(`${root}/src/ui/${name.replace(/\.js$/, ".ts")}`, "utf8");
  }
  return readFileSync(`${root}/${name}`, "utf8");
}

test("Lingora branding and supplied assets are used on product surfaces", () => {
  const manifest = JSON.parse(readExtension("manifest.json"));
  const popup = readExtension("popup.html");
  const vocabulary = readExtension("vocabulary.html");
  const webContent = readExtension("web-content.js");
  const page = readFileSync(`${__dirname}/../../web/src/app/page.tsx`, "utf8");
  const layout = readFileSync(`${__dirname}/../../web/src/app/layout.tsx`, "utf8");
  const packageScript = readFileSync(`${__dirname}/../scripts/package_extension.py`, "utf8");

  assert.match(manifest.name, /^Lingora/);
  assert.equal(manifest.action.default_title, "Lingora");
  assert.match(popup, /<title>Lingora<\/title>/);
  assert.match(popup, /src="lingora-logo-horizontal\.svg"/);
  assert.match(vocabulary, /data-panel="vocabulary"/);
  assert.match(vocabulary, /data-panel="settings"/);
  assert.match(vocabulary, /class="side-rail top-nav"/);
  assert.match(webContent, /document\.createTextNode\("Lingora"\)/);
  assert.match(page, /lingora-extension\.zip/);
  assert.match(page, /aria-label=\{ui\("Lingora home"\)\}/);
  assert.match(layout, /Lingora — Learn from what you watch/);
  assert.match(packageScript, /lingora-extension\.zip/);

  for (const path of [
    "../public/lingora-app-icon.png",
    "../public/lingora-app-icon.svg",
    "../public/lingora-logo-horizontal.svg",
    "../public/lingora-logo-stacked-with-tagline.svg",
    "../../web/public/assets/lingora-app-icon.png",
    "../../web/public/assets/lingora-app-icon.svg",
    "../../web/public/assets/lingora-logo-horizontal.svg",
    "../../web/public/assets/lingora-logo-stacked-with-tagline.svg"
  ]) assert.equal(existsSync(`${__dirname}/${path}`), true, `${path} should exist`);
});

test("free translation engines can be configured separately for web text and captions", () => {
  const popup = readExtension("popup.html");
  const popupScript = readExtension("popup.js");
  const webContent = readExtension("web-content.js");
  const captions = readExtension("content.js");

  assert.match(popup, /id="translation-engine"/);
  assert.match(popup, /id="caption-engine"/);
  assert.match(popup, /Google Translate/);
  assert.match(popup, /MyMemory/);
  assert.match(popupScript, /translationEngine/);
  assert.match(popupScript, /captionEngine/);
  assert.match(webContent, /engine: translationEngine/);
  assert.match(captions, /engine: captionEngine/);
});

test("Vercel packaging requires a deployed Next.js API origin", () => {
  const script = `${__dirname}/../scripts/package_extension.py`;
  assert.throws(
    () => execFileSync("python3", [script], {
      env: { ...process.env, VERCEL: "1", EXTENSION_API_ORIGIN: "", VERCEL_URL: "" },
      stdio: "pipe"
    }),
    /Vercel builds require EXTENSION_API_ORIGIN or VERCEL_URL/
  );
});

test("packaging keeps the WXT API origin and runtime assets", () => {
  const script = `${__dirname}/../scripts/package_extension.py`;
  assert.throws(() => execFileSync("python3", [script], {
    env: { ...process.env, VERCEL: "", VERCEL_URL: "", EXTENSION_API_ORIGIN: "http://localhost:3000" }, stdio: "pipe"
  }), /Release packaging requires an HTTPS EXTENSION_API_ORIGIN/);
  const output = execFileSync("python3", [script, "--dev"], {
    env: { ...process.env, EXTENSION_API_ORIGIN: "http://localhost:3000" },
    encoding: "utf8"
  });
  const zipPath = output.trim();
  assert.equal(zipPath.endsWith(".output/lingora-extension-dev.zip"), true);
  const listing = execFileSync("unzip", ["-p", zipPath, "background.js"], { encoding: "utf8" });
  const manifest = JSON.parse(execFileSync("unzip", ["-p", zipPath, "manifest.json"], { encoding: "utf8" }));
  const members = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" }).trim().split("\n");
  assert.match(listing, /http:\/\/localhost:3000/);
  assert.match(listing, /bridge-status/, "packaged background must include the current session bridge");
  assert.ok(manifest.host_permissions.includes("http://localhost:3000/*"));
  const sourceManifest = JSON.parse(readExtension("manifest.json"));
  assert.deepEqual(manifest, sourceManifest);
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.service_worker, "background.js");
  assert.equal(manifest.background.type, undefined);
  assert.deepEqual(manifest.permissions, ["storage", "tabs", "sidePanel"]);
  assert.ok(members.includes("background.js"));
  for (const entry of manifest.content_scripts) {
    for (const asset of [...entry.js, ...(entry.css || [])]) assert.ok(members.includes(asset), asset);
  }
  assert.ok(members.includes("popup.html"));
  assert.ok(members.includes("vocabulary.html"));
  assert.equal(members.includes("icons.js"), false);
  for (const page of ["popup.html", "vocabulary.html"]) {
    const html = execFileSync("unzip", ["-p", zipPath, page], { encoding: "utf8" });
    assert.doesNotMatch(html, /icons\.js/);
  }
  assert.ok(members.some(path => path.startsWith("chunks/")));
  assert.ok(!members.some(path => path.startsWith("src/") || path.endsWith(".ts") || path.endsWith(".map")));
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
      contains: name => this.classes.has(name)
    };
  }
  append(...children) { this.children.push(...children); }
  attachShadow() { this.shadowRoot = new Element(); return this.shadowRoot; }
  replaceChildren(...children) { this.children = children; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  setAttribute(name, value) { this[name] = value; }
  set textContent(value) { this._text = value; this.children = []; }
  get textContent() { return this._text ?? this.children.map(child => child.textContent).join(""); }
}

test("caption translation, saving with context, and caption removal", () => {
  const root = new Element();
  const actions = [];
  const video = { pause: () => actions.push("pause") };
  const document = {
    documentElement: root,
    caption: "A subtle difference",
    createElement: () => new Element(),
    createTextNode: text => ({ textContent: text }),
    querySelector: selector => selector === "video" ? video : null,
    querySelectorAll: () => document.caption ? [{ textContent: document.caption }] : [],
    addEventListener: () => {}
  };
  const messages = [];
  let observer;
  let onStorageChange;
  const chrome = {
    storage: {
      sync: { get: (_defaults, callback) => callback({ enabled: true, sourceLanguage: "en", targetLanguage: "vi" }) },
      onChanged: { addListener: callback => { onStorageChange = callback; } }
    },
    runtime: {
      sendMessage: (message, callback) => {
        if (message.type === "open-caption-word") actions.push("lookup");
        messages.push(message);
        if (callback) callback({ translation: "Một sự khác biệt tinh tế" });
      }
    }
  };
  const window = {}; window.top = window;
  runInNewContext(readExtension("content.js"), {
    window, document, chrome, location: { href: "https://www.youtube.com/watch?v=123" },
    MutationObserver: class { constructor(callback) { observer = callback; } observe() {} },
    requestAnimationFrame: callback => callback()
  });

  const host = root.children.find(child => child.id === "lingora-extension-root");
  const box = host.shadowRoot.children[1];
  const original = box.children[0];
  assert.equal(messages[0].source, "A subtle difference");
  assert.equal(messages[0].sourceLanguage, "en");
  assert.equal(messages[0].language, "vi");
  assert.equal(box.children[1].textContent, "Một sự khác biệt tinh tế");
  assert.equal(root.classList.contains("lingora-captions-active"), true);
  original.children.find(child => child.textContent === "subtle").listeners.click();
  assert.deepEqual(actions, ["pause", "lookup"]);
  assert.equal(messages[1].type, "open-caption-word");
  assert.equal(messages[1].word, "subtle");
  assert.equal(messages[1].context, "A subtle difference");
  assert.equal(box.children.length, 2, "caption clicks should use the shared web word card");

  document.caption = "";
  observer();
  assert.equal(box.classList.contains("off"), true);
  assert.equal(root.classList.contains("lingora-captions-active"), false);

  document.caption = "A new line";
  observer();
  onStorageChange({ enabled: { newValue: false } }, "sync");
  assert.equal(box.classList.contains("off"), true);
  assert.equal(root.classList.contains("lingora-captions-active"), false);
  onStorageChange({ enabled: { newValue: true }, sourceLanguage: { newValue: "fr" } }, "sync");
  assert.equal(messages.at(-1).sourceLanguage, "fr");
  assert.equal(box.classList.contains("off"), false);
});

test("web selection does not throw when extension context was invalidated", () => {
  class Element {
    constructor() {
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.classes = new Set();
      this.classList = {
        add: name => this.classes.add(name),
        remove: name => this.classes.delete(name),
        toggle: (name, force) => force ? this.classes.add(name) : this.classes.delete(name),
        contains: name => this.classes.has(name)
      };
    }
    append(...children) { this.children.push(...children); }
    attachShadow() { this.shadowRoot = new Element(); return this.shadowRoot; }
    replaceChildren(...children) { this.children = children; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    setAttribute(name, value) { this[name] = value; }
    closest() { return null; }
    querySelector() { return null; }
    set textContent(value) { this._text = value; this.children = []; }
    get textContent() { return this._text ?? this.children.map(child => child.textContent || "").join(""); }
  }

  const root = new Element();
  const paragraph = new Element();
  paragraph.nodeType = 1;
  paragraph.innerText = "A selected sentence.";
  const selection = {
    toString: () => "selected sentence",
    rangeCount: 1,
    anchorNode: { parentElement: new Element() },
    getRangeAt: () => ({
      commonAncestorContainer: paragraph,
      getBoundingClientRect: () => ({ left: 100, top: 100, bottom: 120, width: 120 })
    })
  };
  const documentListeners = {};
  const document = {
    documentElement: root,
    createElement: () => new Element(),
    createElementNS: (_namespace, name) => { const element = new Element(); element.tagName = name; return element; },
    createTextNode: text => ({ textContent: text }),
    querySelectorAll: () => [],
    addEventListener: (name, callback) => { documentListeners[name] = callback; }
  };
  let invalidated = false;
  const chrome = {
    storage: {
      sync: { get: (defaults, callback) => callback({ ...defaults, autoTranslateSelection: true }) },
      onChanged: { addListener: () => {} }
    },
    runtime: {
      onMessage: { addListener: () => {} },
      sendMessage: (message, callback) => {
        if (invalidated) throw new Error("Extension context invalidated.");
        if (message.type === "get-highlight-words") callback({ words: [] });
      }
    }
  };
  const window = { getSelection: () => selection };
  window.top = window;

  runInNewContext(readExtension("web-content.js"), {
    window, document, chrome,
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9 },
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: callback => callback(),
    setTimeout: callback => callback(),
    innerWidth: 1200, innerHeight: 800
  });

  invalidated = true;
  assert.doesNotThrow(() => documentListeners.mouseup());
  const bubble = root.children[0].shadowRoot.children[1];
  assert.equal(bubble.children[1].children[1].textContent, "The extension was updated. Reload this page to continue.");
});

test("selected word card saves with the heart and toggles known status separately", () => {
  class Element {
    constructor() {
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.dataset = {};
      this.classes = new Set();
      this.classList = {
        add: name => this.classes.add(name),
        remove: name => this.classes.delete(name),
        toggle: (name, force) => force ? this.classes.add(name) : this.classes.delete(name),
        contains: name => this.classes.has(name)
      };
    }
    set className(value) { this._className = value; this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
    get className() { return this._className || ""; }
    append(...children) { this.children.push(...children); for (const child of children) child.parent = this; }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
    focus() {}
    attachShadow() { this.shadowRoot = new Element(); return this.shadowRoot; }
    replaceChildren(...children) { this.children = []; this.append(...children); }
    prepend(child) { this.children.unshift(child); child.parent = this; }
    get options() { return this.children; }
    get isConnected() { return true; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    setAttribute(name, value) { this[name] = value; }
    closest(selector) { for (let node = this; node; node = node.parent) if (selector.startsWith(".") && node.classList.contains(selector.slice(1))) return node; return null; }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    querySelectorAll(selector) {
      const className = selector.split(/\s+/).at(-1).replace(/^\./, "");
      const found = [];
      const visit = element => {
        for (const child of element.children || []) {
          if (!(child instanceof Element)) continue;
          if (selector.startsWith(".") && child.classList.contains(className)) found.push(child);
          visit(child);
        }
      };
      visit(this);
      return found;
    }
    set textContent(value) { this._text = value; this.children = []; }
    get textContent() { return this._text ?? this.children.map(child => child.textContent || "").join(""); }
  }

  const root = new Element();
  const body = new Element();
  const paragraph = new Element();
  paragraph.nodeType = 1;
  paragraph.innerText = "Take three minutes.";
  let selectedText = "minutes";
  const selection = {
    toString: () => selectedText,
    rangeCount: 1,
    anchorNode: { parentElement: new Element() },
    getRangeAt: () => ({
      commonAncestorContainer: paragraph,
      getBoundingClientRect: () => ({ left: 100, top: 100, bottom: 120, width: 60 })
    })
  };
  const documentListeners = {};
  const document = {
    documentElement: root,
    body,
    createElement: () => new Element(),
    createElementNS: (_namespace, name) => { const element = new Element(); element.tagName = name; return element; },
    createTextNode: text => ({ textContent: text }),
    querySelectorAll: () => [],
    createTreeWalker: () => ({ nextNode: () => false }),
    addEventListener: (name, callback) => { documentListeners[name] = callback; }
  };
  const messages = [];
  const storageChanges = [];
  let highlightWords = [];
  let deletionCandidates = [];
  let moveFailure = false;
  let onStorageChanged;
  const playedAudio = [];
  const chrome = {
    storage: {
      sync: {
        get: (defaults, callback) => callback({ ...defaults, uiLanguage: "vi" }),
        set: values => { storageChanges.push(values); return Promise.resolve(); }
      },
      onChanged: { addListener: callback => { onStorageChanged = callback; } }
    },
    runtime: {
      onMessage: { addListener: () => {} },
      sendMessage: (message, callback) => {
        messages.push(message);
        if (message.type === "get-highlight-words") callback({ words: highlightWords });
        else if (message.type === "translate-selection") callback({
          translation: "phút", phonetic: "ˈmɪnɪts",
          pronunciations: {
            US: { phonetic: "/ˈmɪnɪt/", audio: "https://api.dictionaryapi.dev/media/pronunciations/en/minutes-us.mp3" },
            UK: { phonetic: "ˈmɪnɪts", audio: "https://ssl.gstatic.com/dictionary/static/sounds/minutes--_gb_1.mp3" }
          },
          definitions: [{ partOfSpeech: "noun", definition: "A period of sixty seconds." }]
        });
        else if (message.type === "record-word-lookup") callback({ count: 1 });
        else if (message.type === "get-word-lookup-count") callback({ count: 1 });
        else if (message.type === "save-word") { deletionCandidates = [{ word: message.item.word, targetLanguage: message.item.targetLanguage, deck: "Travel" }]; callback({ saved: true }); }
        else if (message.type === "move-word") callback(moveFailure ? { error: "Move failed" } : { ok: true });
        else if (message.type === "select-save-deck") callback({ ok: true });
        else if (message.type === "list-save-decks") callback({ decks: ["My words", "Travel", "Work"], activeDeck: "My words" });
        else if (message.type === "list-word-deletion-candidates") callback({ ownerId: "user-a", items: deletionCandidates });
        else if (message.type === "stage-word-deletion") callback({ operation: {} });
      }
    }
  };
  const window = { getSelection: () => selection };
  window.top = window;

  runInNewContext(readExtension("web-content.js"), {
    window, document, chrome,
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9 },
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} },
    Audio: class { constructor(src) { this.src = src; } play() { playedAudio.push(this.src); return Promise.resolve(); } },
    requestAnimationFrame: callback => callback(),
    setTimeout: callback => callback(),
    innerWidth: 1200, innerHeight: 800
  });
  documentListeners.mouseup();

  const shadow = root.children[0].shadowRoot;
  const bubble = shadow.children[1];
  const trigger = shadow.children.find(child => child.classList.contains("selection-trigger"));
  assert.equal(trigger.classList.contains("open"), true);
  assert.equal(messages.some(message => message.type === "translate-selection"), false);
  trigger.listeners.click();
  const recordedLookups = messages.filter(message => message.type === "record-word-lookup").length;
  onStorageChanged({ uiLanguage: { newValue: "en" } }, "sync");
  assert.equal(bubble.querySelector(".known-status").title, "Mark as known");
  assert.equal(bubble.querySelector(".hover-translation").textContent, "phút", "dictionary data must retain its original language");
  assert.equal(messages.filter(message => message.type === "record-word-lookup").length, recordedLookups, "language change must not count another lookup");
  onStorageChanged({ uiLanguage: { newValue: "vi" } }, "sync");
  let known = bubble.querySelector(".known-status");
  let saved = bubble.querySelector(".saved-word-button");
  assert.equal(known.title, "Đánh dấu là đã biết");
  assert.equal(saved.title, "Lưu từ");
  assert.equal(bubble.querySelector(".query-count").textContent, "1");
  assert.equal(bubble.querySelector(".hover-sense"), null, "compact card omits definitions");
  assert.equal(bubble.querySelector(".word-context"), null, "compact card omits context");
  assert.equal(bubble.querySelector(".translation-label").textContent, "VI");
  bubble.querySelector(".word-detail-button").listeners.click();
  assert.equal(bubble.classList.contains("word-detail-open"), true);
  assert.equal(bubble.querySelector(".hover-sense").textContent, "n.A period of sixty seconds.");
  assert.match(bubble.querySelector(".word-context").textContent, /Take three minutes/);
  bubble.querySelector(".word-back").listeners.click();
  assert.equal(bubble.classList.contains("word-detail-open"), false);
  assert.equal(bubble.querySelector(".hover-sense"), null);
  known = bubble.querySelector(".known-status");
  saved = bubble.querySelector(".saved-word-button");
  const pronunciation = bubble.querySelector(".pronunciation");
  const accent = pronunciation.children[0];
  const phonetic = pronunciation.children[1];
  const speaker = pronunciation.children[2];
  assert.equal(accent.textContent, "US");
  assert.equal(phonetic.textContent, "/ˈmɪnɪt/");
  accent.listeners.click();
  assert.equal(accent.textContent, "UK");
  assert.equal(phonetic.textContent, "/ˈmɪnɪts/");
  assert.equal(storageChanges.at(-1).pronunciationAccent, "UK");
  selectedText = "";
  documentListeners.mouseup({ composedPath: () => [accent, bubble, root.children[0]] });
  assert.equal(bubble.classList.contains("open"), true, "mouse-up inside the popup should not close it");
  speaker.listeners.click();
  assert.equal(playedAudio[0], "https://ssl.gstatic.com/dictionary/static/sounds/minutes--_gb_1.mp3");

  known.listeners.click();
  assert.equal(storageChanges.at(-1).knownWords[0], "minutes");
  assert.equal(known.title, "Đã biết");
  const deckSelect = bubble.querySelector(".word-deck-select");
  deckSelect.value = "Travel";
  deckSelect.listeners.change();
  assert.equal(messages.filter(message => message.type === "select-save-deck").at(-1).deck, "Travel", "an unsaved word changes the default destination");
  assert.equal(messages.some(message => message.type === "move-word"), false, "choosing the destination of an unsaved word must not move an existing word");
  saved.listeners.click();
  assert.equal(messages.filter(message => message.type === "save-word").at(-1).item.context, "Take three minutes.");
  assert.equal(messages.filter(message => message.type === "save-word").at(-1).item.deck, "Travel");
  assert.equal(saved.title, "Xóa từ");
  assert.equal(deckSelect.value, "Travel", "saved word displays its actual deck");
  onStorageChanged({ activeDeck: { newValue: "My words" } }, "sync");
  assert.equal(deckSelect.value, "Travel", "changing default deck must not replace the saved word's deck");
  const noun = { id: "00000000-0000-4000-8000-000000000001", revision: "00000000-0000-4000-8000-000000000011", word: "minutes", lemma: "minute", partOfSpeech: "noun", sourceLanguage: "en", targetLanguage: "vi" };
  const verb = { id: "00000000-0000-4000-8000-000000000002", revision: "00000000-0000-4000-8000-000000000012", word: "minutes", lemma: "minute", partOfSpeech: "verb", sourceLanguage: "en", targetLanguage: "vi" };
  deletionCandidates = [noun, verb];
  highlightWords = ["minutes"];
  deckSelect.value = "Travel";
  deckSelect.listeners.change();
  assert.equal(messages.filter(message => message.type === "move-word").length, 0, "ambiguous words require a choice before moving");
  let movePicker = bubble.querySelector(".word-move-picker");
  assert.ok(movePicker);
  movePicker.children[2].listeners.click();
  const moveRequest = messages.filter(message => message.type === "move-word").at(-1);
  assert.equal(moveRequest.id, verb.id);
  assert.equal(moveRequest.expectedOwnerId, "user-a");
  assert.equal(moveRequest.deck, "Travel");
  assert.equal(deckSelect.disabled, false);
  moveFailure = true;
  deletionCandidates = [noun];
  deckSelect.value = "Work";
  deckSelect.listeners.change();
  assert.equal(deckSelect.value, "Travel", "failed move restores the previous destination");
  assert.equal(bubble.querySelector(".word-move-status").textContent, "Move failed");
  moveFailure = false;
  deletionCandidates = [noun, verb];
  deckSelect.value = "Work";
  deckSelect.listeners.change();
  assert.ok(bubble.querySelector(".word-move-picker"));
  saved.listeners.click();
  assert.equal(bubble.querySelector(".word-move-picker"), null, "opening the delete picker cancels the pending move");
  assert.ok(bubble.querySelector(".word-delete-picker"));
  assert.equal(deckSelect.disabled, false);
  onStorageChanged({ session: { newValue: { userId: "user-b" } } }, "local");
  assert.equal(bubble.querySelector(".word-move-picker"), null, "account change clears pending move choices");
  assert.equal(deckSelect.disabled, false);
  saved.listeners.click();
  assert.equal(messages.filter(message => message.type === "stage-word-deletion").length, 0, "ambiguous words require explicit selection");
  let picker = bubble.querySelector(".word-delete-picker");
  assert.ok(picker);
  onStorageChanged({ session: { newValue: { userId: "user-b" } } }, "local");
  assert.equal(bubble.querySelector(".word-delete-picker"), null, "account change clears the old owner's choices");
  saved.listeners.click();
  picker = bubble.querySelector(".word-delete-picker");
  assert.match(picker.children[2].textContent, /verb/);
  picker.children[2].listeners.click();
  const firstDeletion = messages.filter(message => message.type === "stage-word-deletion").at(-1);
  assert.equal(firstDeletion.id, verb.id);
  assert.equal(firstDeletion.revision, verb.revision);
  assert.equal(firstDeletion.expectedOwnerId, "user-a");
  assert.equal(saved.title, "Xóa từ", "remaining homonym stays highlighted");
  deletionCandidates = [noun];
  highlightWords = [];
  saved.listeners.click();
  assert.equal(messages.filter(message => message.type === "stage-word-deletion").at(-1).id, noun.id);
  assert.equal(saved.title, "Lưu từ");

  selectedText = "a ".repeat(1000).trimEnd() + "!";
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  assert.equal(trigger.classList.contains("open"), true, "2,000-character selection has a translation trigger");
  trigger.listeners.click();
  assert.equal(messages.filter(message => message.type === "translate-selection").at(-1).text, selectedText);
  const count = messages.filter(message => message.type === "translate-selection").length;
  selectedText += "!";
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  assert.equal(messages.filter(message => message.type === "translate-selection").length, count, "over-limit selections are ignored");
});

test("manual selection mode shows a Lingora button before opening the lookup card", async () => {
  class Element {
    constructor() {
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.dataset = {};
      this.classes = new Set();
      this.classList = {
        add: name => this.classes.add(name),
        remove: name => this.classes.delete(name),
        toggle: (name, force) => force ? this.classes.add(name) : this.classes.delete(name),
        contains: name => this.classes.has(name)
      };
    }
    set className(value) { this._className = value; this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
    get className() { return this._className || ""; }
    append(...children) { this.children.push(...children); }
    attachShadow() { this.shadowRoot = new Element(); return this.shadowRoot; }
    replaceChildren(...children) { this.children = children; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    setAttribute(name, value) { this[name] = value; }
    closest() { return null; }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    querySelectorAll(selector) {
      const className = selector.split(/\s+/).at(-1).replace(/^\./, "");
      const found = [];
      const visit = element => {
        for (const child of element.children || []) {
          if (!(child instanceof Element)) continue;
          if (child.classList.contains(className)) found.push(child);
          visit(child);
        }
      };
      visit(this);
      return found;
    }
    set textContent(value) { this._text = value; this.children = []; }
    get textContent() { return this._text ?? this.children.map(child => child.textContent || "").join(""); }
  }

  const root = new Element();
  const paragraph = new Element();
  paragraph.nodeType = 1;
  paragraph.innerText = "A subtle difference.";
  let selectedText = "subtle";
  const selection = {
    toString: () => selectedText,
    rangeCount: 1,
    anchorNode: { parentElement: new Element() },
    getRangeAt: () => ({
      commonAncestorContainer: paragraph,
      getBoundingClientRect: () => ({ left: 100, top: 100, right: 150, bottom: 120, width: 50 })
    })
  };
  const documentListeners = {};
  const document = {
    documentElement: root,
    body: paragraph,
    createElement: name => { const element = new Element(); element.tagName = name; return element; },
    createElementNS: (_namespace, name) => { const element = new Element(); element.tagName = name; return element; },
    createTextNode: text => ({ textContent: text }),
    querySelectorAll: () => [],
    createTreeWalker: () => ({ nextNode: () => false }),
    addEventListener: (name, callback) => { documentListeners[name] = callback; }
  };
  const messages = [];
  const chrome = {
    storage: {
      sync: { get: (defaults, callback) => callback({ ...defaults, autoTranslateSelection: false }) },
      onChanged: { addListener: () => {} }
    },
    runtime: {
      getURL: path => `chrome-extension://test/${path}`,
      onMessage: { addListener: () => {} },
      sendMessage: (message, callback) => {
        messages.push(message);
        if (message.type === "get-highlight-words") callback({ words: [] });
        else if (message.type === "translate-selection") callback({
          translation: "tinh tế",
          definitions: [{ partOfSpeech: "adjective", definition: "Not obvious or easy to notice." }]
        });
        else if (message.type === "record-word-lookup") callback({ count: 1 });
        else if (message.type === "get-word-lookup-count") callback({ count: 1 });
        else if (message.type === "save-selection-sentence") callback({ saved: true, pending: true });
      }
    }
  };
  const windowListeners = {};
  const window = {
    getSelection: () => selection,
    addEventListener: (name, callback) => { windowListeners[name] = callback; },
  };
  window.top = window;

  let clipboardFailure = false;
  const copied = [];
  const navigator = { clipboard: { writeText: async value => { if (clipboardFailure) throw new Error("denied"); copied.push(value); } } };
  runInNewContext(readExtension("web-content.js"), {
    window, document, chrome,
    navigator,
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9 },
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: callback => callback(),
    setTimeout: callback => callback(),
    innerWidth: 1200, innerHeight: 800
  });

  const host = root.children[0];
  const shadow = host.shadowRoot;
  const bubble = shadow.children[1];
  assert.equal(messages.filter(message => message.type === "sync-pending-sentences").length, 1);
  windowListeners.online();
  assert.equal(messages.filter(message => message.type === "sync-pending-sentences").length, 2);
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  const trigger = shadow.children.find(child => child.classList.contains("selection-trigger"));
  assert.ok(trigger, "manual mode should provide the Lingora selection button");
  assert.equal(trigger.children[0].tagName, "img", "selection action uses the Lingora brand icon");
  assert.equal(trigger.children[0].src, "chrome-extension://test/lingora-app-icon.png");
  assert.equal(trigger.classList.contains("open"), true);
  assert.equal(bubble.classList.contains("open"), false, "selecting text alone should not open its lookup card");
  assert.equal(messages.some(message => message.type === "translate-selection"), false);

  trigger.listeners.click();
  assert.equal(bubble.classList.contains("open"), true);
  assert.equal(messages.some(message => message.type === "translate-selection" && message.text === "subtle"), true);
  assert.equal(bubble.querySelector(".hover-sense"), null);
  assert.ok(bubble.querySelector(".word-save-group").querySelector(".word-deck-select"));
  assert.ok(bubble.querySelector(".word-save-group").querySelector(".saved-word-button"));
  bubble.querySelector(".word-detail-button").listeners.click();
  assert.equal(bubble.querySelector(".hover-sense").textContent, "adj.Not obvious or easy to notice.");
  bubble.querySelector(".word-back").listeners.click();
  const mark = {
    textContent: "subtle", parentElement: paragraph,
    getBoundingClientRect: () => ({ left: 100, top: 100, bottom: 120 }),
    closest: () => mark
  };
  documentListeners.pointerover({ target: mark });
  const hoverCard = shadow.children[2];
  assert.equal(hoverCard.querySelector(".hover-word").textContent, bubble.querySelector(".hover-word").textContent);
  assert.equal(hoverCard.querySelector(".hover-sense"), null);
  assert.equal(hoverCard.querySelector(".query-count").textContent, bubble.querySelector(".query-count").textContent);
  assert.ok(hoverCard.querySelector(".known-status") && hoverCard.querySelector(".saved-word-button"));
  hoverCard.querySelector(".word-detail-button").listeners.click();
  assert.equal(hoverCard.classList.contains("word-detail-open"), true);
  assert.equal(hoverCard.querySelector(".hover-sense").textContent, "adj.Not obvious or easy to notice.");
  documentListeners.scroll({ composedPath: () => [hoverCard, shadow, host] });
  assert.equal(hoverCard.classList.contains("open"), true, "scrolling definitions inside the card keeps it open");
  hoverCard.listeners.pointerleave();
  assert.equal(hoverCard.classList.contains("open"), true, "detail view stays open after pointer leaves hover card");
  hoverCard.querySelector(".word-back").listeners.click();

  const known = bubble.querySelector(".known-status");
  known.listeners.click();
  selectedText = "";
  documentListeners.mouseup({ composedPath: () => [known, bubble, shadow, host] });
  assert.equal(bubble.classList.contains("open"), true, "interacting inside the card should keep it open");

  documentListeners.mousedown({ composedPath: () => [paragraph, document] });
  assert.equal(bubble.classList.contains("open"), false, "clicking outside should close the card");

  selectedText = "subtle";
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  trigger.listeners.click();
  bubble.querySelector(".close").listeners.click();
  assert.equal(bubble.classList.contains("open"), false, "the close button should close the card");

  selectedText = "A subtle difference";
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  trigger.listeners.click();
  assert.equal(bubble.classList.contains("long"), true, "all multiword selections use the sentence card");
  const translate = bubble.querySelector(".long-tool");
  assert.equal(translate["aria-label"], "Translate selected text");
  assert.match(translate.innerHTML, /<svg/, "translation tool has its own SVG icon");
  const saveSentence = bubble.querySelector(".sentence-save");
  assert.ok(saveSentence, "a successful sentence translation offers Save sentence");
  saveSentence.onclick();
  const saveRequest = messages.at(-1);
  assert.equal(saveRequest.type, "save-selection-sentence");
  assert.equal(saveRequest.sourceText, "A subtle difference");
  assert.equal(saveRequest.translatedText, "tinh tế");
  assert.equal(saveSentence.getAttribute ? saveSentence.getAttribute("aria-pressed") : saveSentence["aria-pressed"], "true");
  assert.equal(bubble.querySelector(".long-status")?.textContent, "Will sync after sign in or when online.");
  const copy = bubble.querySelectorAll(".long-tool").find(button => button["aria-label"] === "Copy translation");
  copy.listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(copied, ["tinh tế"]);
  assert.equal(bubble.querySelector(".long-status")?.textContent, "Translation copied.");
  clipboardFailure = true;
  copy.listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(bubble.querySelector(".long-status")?.textContent, "Copy failed. Check clipboard permissions.");
  navigator.clipboard = undefined;
  copy.listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(bubble.querySelector(".long-status")?.textContent, "Copy failed. Check clipboard permissions.");
  translate.listeners.click();
  assert.equal(bubble.querySelector(".long-status")?.textContent, "");
  assert.equal(bubble.querySelectorAll(".long-status").length, 1);

  selectedText = "This longer sentence keeps every selected sentence on the same translation card style.";
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  trigger.listeners.click();
  assert.equal(bubble.classList.contains("long"), true, "long sentences keep using the same sentence card");
  assert.ok(bubble.querySelector(".long-translation"));
});

test("background translates only valid YouTube caption requests", async () => {
  let onMessage;
  let fetches = 0;
  runInNewContext(readExtension("background.js"), {
    chrome: { runtime: { onMessage: { addListener: callback => { onMessage = callback; } } } },
    URL,
    TextEncoder,
    fetch: async () => {
      fetches++;
      return { ok: true, json: async () => ({ translation: "Xin chào" }) };
    }
  });

  test("translation requests include a timeout signal when AbortController is available", async () => {
    let onMessage;
    let signal;
    class Controller {
      constructor() { this.signal = { aborted: false }; }
      abort() { this.signal.aborted = true; }
    }
    runInNewContext(readExtension("background.js"), {
      chrome: { runtime: { onMessage: { addListener: callback => { onMessage = callback; } } } },
      URL,
      TextEncoder,
      AbortController: Controller,
      setTimeout,
      clearTimeout,
      Date,
      fetch: async (_url, options) => {
        signal = options.signal;
        return { ok: true, json: async () => ({ translation: "Xin chào" }) };
      }
    });
    const response = await new Promise(resolve => onMessage(
      { type: "translate-caption", source: "Timeout check", sourceLanguage: "en", language: "vi" },
      { tab: { url: "https://www.youtube.com/watch?v=123" } },
      resolve
    ));
    assert.equal(response.translation, "Xin chào");
    assert.equal(typeof signal, "object");
    assert.equal(signal.aborted, false);
  });

  const send = (message, url = "https://www.youtube.com/watch?v=123") => new Promise(resolve => {
    onMessage(message, { tab: { url } }, resolve);
  });
  const message = { type: "translate-caption", source: "Hello", sourceLanguage: "en", language: "vi" };
  assert.equal((await send(message)).translation, "Xin chào");
  assert.equal((await send(message)).translation, "Xin chào");
  assert.equal(fetches, 1);
  assert.equal((await send(message, "https://example.com/")).error, "Unsupported page");
  assert.equal((await send({ ...message, language: "invalid" })).error, "Invalid caption or language");
});

test("SiliconFlow translations use the saved model and caption cache distinguishes model changes", async () => {
  let onMessage;
  let model = "vendor/first";
  const requests = [];
  runInNewContext(readExtension("background.js"), {
    chrome: {
      runtime: { onMessage: { addListener: callback => { onMessage = callback; } } },
      storage: {
        sync: { get: async () => ({ siliconflowModel: model }) },
        local: { get: async () => ({}) },
      },
    },
    URL, TextEncoder, Date,
    fetch: async (_url, options) => {
      requests.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ translation: `Result ${requests.length}` }) };
    },
  });
  const send = message => new Promise(resolve => onMessage(message, { tab: { url: "https://www.youtube.com/watch?v=123" } }, resolve));
  const caption = { type: "translate-caption", source: "Hello again", sourceLanguage: "en", language: "vi", engine: "siliconflow" };
  assert.equal((await send(caption)).translation, "Result 1");
  assert.equal((await send(caption)).translation, "Result 1");
  model = "vendor/second";
  assert.equal((await send(caption)).translation, "Result 2");
  assert.deepEqual(requests.map(request => request.model), ["vendor/first", "vendor/second"]);
  await send({ type: "translate-selection", text: "A whole sentence", sourceLanguage: "en", language: "vi", engine: "siliconflow", model: "explicit/model" });
  assert.equal(requests[2].model, "explicit/model");
});

test("selection translation accepts 2,000 characters and rejects 2,001", async () => {
  let onMessage;
  let submitted;
  runInNewContext(readExtension("background.js"), {
    chrome: { runtime: { onMessage: { addListener: callback => { onMessage = callback; } } } },
    URL, TextEncoder,
    fetch: async (_url, options) => {
      submitted = JSON.parse(options.body).text;
      return { ok: true, json: async () => ({ translation: "Bản dịch" }) };
    }
  });
  const send = text => new Promise(resolve => onMessage(
    { type: "translate-selection", text, sourceLanguage: "en", language: "vi" },
    { tab: { url: "https://example.com/" } }, resolve
  ));
  const longText = "a ".repeat(1000).trimEnd() + "!";
  assert.equal(longText.length, 2000);
  assert.equal((await send(longText)).translation, "Bản dịch");
  assert.equal(submitted, longText);
  assert.match((await send(longText + "!")).error, /2,000/);
});

test("direct MyMemory fallback translates the entire long selection", async () => {
  let onMessage;
  const chunks = [];
  runInNewContext(readExtension("background.js"), {
    chrome: { runtime: { onMessage: { addListener: callback => { onMessage = callback; } } } },
    URL, TextEncoder, TypeError,
    fetch: async url => {
      if (String(url).includes("/api/translate")) throw new TypeError("Failed to fetch");
      const chunk = new URL(url).searchParams.get("q");
      chunks.push(chunk);
      return { ok: true, json: async () => ({ responseStatus: 200, responseData: { translatedText: chunk } }) };
    }
  });
  const text = "界".repeat(700);
  const result = await new Promise(resolve => onMessage(
    { type: "translate-selection", text, sourceLanguage: "ja", language: "vi", engine: "mymemory" },
    { tab: { url: "https://example.com/" } }, resolve
  ));
  assert.equal(chunks.join(""), text);
  assert.ok(chunks.every(chunk => new TextEncoder().encode(chunk).length <= 460));
  assert.equal(result.translation.replaceAll(" ", ""), text);
});

test("selection explains when the configured Lingora API cannot be reached", async () => {
  let onMessage;
  runInNewContext(readExtension("background.js"), {
    chrome: { runtime: { onMessage: { addListener: callback => { onMessage = callback; } } } },
    URL, TextEncoder, TypeError,
    fetch: async () => { throw new TypeError("Failed to fetch"); }
  });
  const response = await new Promise(resolve => onMessage(
    { type: "translate-selection", text: "A selected sentence", sourceLanguage: "en", language: "vi" },
    { tab: { url: "https://example.com/" } }, resolve
  ));
  assert.match(response.error, /localhost:3000/);
  assert.match(response.error, /pnpm dev:web/);
});

test("translation request allows time for both providers before aborting", async () => {
  let onMessage;
  const delays = [];
  class Controller { constructor() { this.signal = {}; } abort() {} }
  runInNewContext(readExtension("background.js"), {
    chrome: { runtime: { onMessage: { addListener: callback => { onMessage = callback; } } } },
    URL, TextEncoder, AbortController: Controller,
    setTimeout: (_callback, delay) => { delays.push(delay); return 1; },
    clearTimeout: () => {},
    fetch: async () => ({ ok: true, json: async () => ({ translation: "Bản dịch" }) })
  });
  const response = await new Promise(resolve => onMessage(
    { type: "translate-selection", text: "A selected sentence", sourceLanguage: "en", language: "vi" },
    { tab: { url: "https://example.com/" } }, resolve
  ));
  assert.equal(response.translation, "Bản dịch");
  assert.ok(delays.some(delay => delay >= 17000), `translation timeout was ${delays.join(", ")} ms`);
});

test("caption word opens the shared web card only for a valid YouTube tab", async () => {
  let onMessage;
  const relayed = [];
  const chrome = {
    runtime: { onMessage: { addListener: callback => { onMessage = callback; } } },
    tabs: { sendMessage: (tabId, message, callback) => { relayed.push({ tabId, message }); callback({ ok: true }); } }
  };
  runInNewContext(readExtension("background.js"), { chrome, URL, TextEncoder });
  const send = (message, url) => new Promise(resolve => onMessage(message, { tab: { id: 9, url } }, resolve));
  const message = { type: "open-caption-word", word: "subtle", context: "A subtle difference.", rect: { left: 20, top: 40, bottom: 60, width: 50 } };
  assert.equal((await send(message, "https://www.youtube.com/watch?v=1")).ok, true);
  assert.equal(relayed.length, 1);
  assert.equal(relayed[0].message.type, "open-word-card");
  assert.equal(relayed[0].message.context, "A subtle difference.");
  assert.equal((await send(message, "https://example.com/")).error, "Invalid caption word");
  assert.equal(relayed.length, 1);
});

test("web lookup keeps available US and UK pronunciation variants", async () => {
  let onMessage;
  runInNewContext(readExtension("background.js"), {
    chrome: { runtime: { onMessage: { addListener: callback => { onMessage = callback; } } } },
    URL, TextEncoder,
    fetch: async url => String(url).endsWith("/api/dictionary")
      ? { ok: true, json: async () => ({ entry: {
        phonetic: "/ˈmɪnɪts/",
        phonetics: [
          { text: "/ˈmɪnɪt/", audio: "https://localhost:3000/api/dictionary/audio/us/minutes.mp3" },
          { text: "/ˈmɪnɪts/", audio: "https://localhost:3000/api/dictionary/audio/gb/minutes.mp3" }
        ],
        meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "A period of sixty seconds." }] }]
      } }) }
      : { ok: true, json: async () => ({ translation: "phút" }) }
  });

  const response = await new Promise(resolve => onMessage(
    { type: "translate-selection", text: "minutes", sourceLanguage: "en", language: "vi" },
    { tab: { url: "https://example.com/" } }, resolve
  ));
  assert.equal(response.phonetic, "ˈmɪnɪts");
  assert.equal(response.pronunciations.US.phonetic, "ˈmɪnɪt");
  assert.equal(response.pronunciations.UK.phonetic, "ˈmɪnɪts");
  assert.equal(response.translation, "phút");
});

test("vocabulary panel translates saved phrases without dictionary lookup", async () => {
  let onMessage;
  const requests = [];
  runInNewContext(readExtension("background.js"), {
    chrome: { runtime: { getURL: path => `chrome-extension://test/${path}`, onMessage: { addListener: callback => { onMessage = callback; } } } },
    URL, TextEncoder,
    fetch: async url => { requests.push(String(url)); return { ok: true, json: async () => ({ translation: "một chút" }) }; }
  });
  const response = await new Promise(resolve => onMessage(
    { type: "lookup-word", word: "a little", sourceLanguage: "en", language: "vi" },
    { url: "chrome-extension://test/vocabulary.html" }, resolve
  ));
  assert.equal(response.translation, "một chút");
  assert.equal(requests.some(url => url.endsWith("/api/dictionary")), false);
});

test("background falls back when the primary provider rate limits", async () => {
  let onMessage;
  const requests = [];
  runInNewContext(readExtension("background.js"), {
    chrome: { runtime: { onMessage: { addListener: callback => { onMessage = callback; } } } },
    URL, TextEncoder,
    fetch: async url => {
      requests.push(String(url));
      return { ok: true, json: async () => ({ translation: "Xin chào", engine: "mymemory", fallback: true }) };
    }
  });
  const response = await new Promise(resolve => onMessage(
    { type: "translate-caption", source: "Hello", sourceLanguage: "en", language: "vi" },
    { tab: { url: "https://www.youtube.com/watch?v=123" } }, resolve
  ));
  assert.equal(response.translation, "Xin chào");
  assert.equal(requests.length, 1);
  assert.match(requests[0], /\/api\/translate$/);
});

test("background tries the selected free engine first", async () => {
  let onMessage;
  const requests = [];
  runInNewContext(readExtension("background.js"), {
    chrome: { runtime: { onMessage: { addListener: callback => { onMessage = callback; } } } },
    URL, TextEncoder,
    fetch: async url => {
      requests.push(String(url));
      return { ok: true, json: async () => ({ translation: "Xin chào từ MyMemory", engine: "mymemory" }) };
    }
  });
  const response = await new Promise(resolve => onMessage(
    { type: "translate-caption", source: "Hello", sourceLanguage: "en", language: "vi", engine: "mymemory" },
    { tab: { url: "https://www.youtube.com/watch?v=123" } }, resolve
  ));
  assert.equal(response.translation, "Xin chào từ MyMemory");
  assert.equal(requests.length, 1);
  assert.match(requests[0], /\/api\/translate$/);
});

test("web vocabulary can be removed by heart and lookup counts are per word", async () => {
  let onMessage;
  let now = Date.now();
  class TestDate extends Date { static now() { return now; } }
  const storage = { savedWords: [], wordLookupCounts: {} };
  const chrome = {
    runtime: {
      id: "test",
      getURL: path => `chrome-extension://test/${path}`,
      onMessage: { addListener: callback => { onMessage = callback; } }
    },
    storage: { local: {
      get: async query => typeof query === "string" ? { [query]: storage[query] }
        : Array.isArray(query) ? Object.fromEntries(query.map(key => [key, storage[key]]))
        : Object.fromEntries(Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback])),
      set: async values => Object.assign(storage, values)
    } },
    tabs: { query: (_query, callback) => callback([]) }
  };
  runInNewContext(readExtension("background.js"), { chrome, URL, TextEncoder, Date: TestDate, crypto: require("node:crypto").webcrypto, setTimeout: () => 0, clearTimeout: () => {} });
  const send = (message, sender = { id: "test", frameId: 0, url: "https://example.com/", tab: { id: 1, url: "https://example.com/" } }) =>
    new Promise(resolve => {
      const keepAlive = onMessage(message, sender, resolve);
      if (keepAlive !== true) resolve(undefined);
    });

  await send({ type: "save-word", item: { word: "minutes", context: "Take three minutes." } });
  assert.equal(storage.savedWords.length, 1);
  assert.equal((await send({ type: "record-word-lookup", word: "minutes" })).count, 1);
  assert.equal((await send({ type: "record-word-lookup", word: "MINUTES" })).count, 2);
  const candidates = await send({ type: "list-word-deletion-candidates", word: "minutes", targetLanguage: "vi" });
  assert.equal(candidates.items.length, 1);
  assert.ok((await send({ type: "stage-word-deletion", ...candidates.items[0], expectedOwnerId: candidates.ownerId })).operation);
  assert.equal(storage.savedWords.length, 1);
  now += 5001;
  await send({ type: "auth-state" }, { url: "chrome-extension://test/popup.html" });
  for (let i = 0; i < 30 && storage.savedWords.length; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(storage.savedWords.length, 0);
});

test("web vocabulary heart removes the signed-in user's cloud word", async () => {
  let onMessage;
  let now = Date.now();
  class TestDate extends Date { static now() { return now; } }
  const wordId = "123e4567-e89b-12d3-a456-426614174000";
  const revision = "123e4567-e89b-12d3-a456-426614174001";
  const session = { accessToken: "token", refreshToken: "refresh", expiresAt: Math.floor(Date.now() / 1000) + 3600, userId: "reader" };
  const storage = { session, savedWords: [], wordCache: { userId: "reader", cachedAt: Date.now(), words: [{ id: wordId, revision, word: "minutes", targetLanguage: "vi" }] } };
  const requests = [];
  const chrome = {
    runtime: {
      id: "test",
      getURL: path => `chrome-extension://test/${path}`,
      onMessage: { addListener: callback => { onMessage = callback; } }
    },
    storage: { local: {
      get: async query => typeof query === "string" ? { [query]: storage[query] }
        : Array.isArray(query) ? Object.fromEntries(query.map(key => [key, storage[key]]))
        : Object.fromEntries(Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback])),
      set: async values => Object.assign(storage, values)
    } },
    tabs: { query: (_query, callback) => callback([]) }
  };
  runInNewContext(readExtension("background.js"), {
    chrome, URL, TextEncoder, Date: TestDate, crypto: require("node:crypto").webcrypto, setTimeout: () => 0, clearTimeout: () => {},
    fetch: async (url, options = {}) => {
      requests.push({ url: String(url), method: options.method || "GET" });
      return { ok: true, json: async () => options.method === "DELETE" ? {} : { words: [{ id: wordId, word: "minutes" }] } };
    }
  });
  const response = await new Promise(resolve => onMessage(
    { type: "stage-word-deletion", id: wordId, revision, word: "minutes", sourceLanguage: "en", targetLanguage: "vi", lemma: "minutes", partOfSpeech: "unknown", expectedOwnerId: "reader" },
    { id: "test", frameId: 0, url: "https://example.com/", tab: { id: 1, url: "https://example.com/" } }, resolve
  ));

  assert.ok(response.operation);
  assert.equal(requests.some(request => request.method === "DELETE"), false);
  now += 5001;
  await new Promise(resolve => onMessage({ type: "auth-state" }, { url: "chrome-extension://test/popup.html" }, resolve));
  for (let i = 0; i < 30 && !requests.some(request => request.method === "DELETE"); i++) await new Promise(resolve => setImmediate(resolve));
  assert.ok(requests.some(request => request.method === "DELETE" && request.url.endsWith(`/api/words/${wordId}?revision=${revision}`)));
  for (let i = 0; i < 30 && storage.wordCache.words.length; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(storage.wordCache.words.length, 0);
});

test("offline words and sentences sync after sign-in without importing another account's queue", async () => {
  let onMessage;
  const storage = {
    savedWords: [{ word: "foreign", context: "other account", url: "https://www.youtube.com/watch?v=1", savedAt: 1, ownerId: "other" }],
    pendingSentences: [{ sourceText: "Foreign sentence", translatedText: "Câu người khác", sourceLanguage: "en",
      targetLanguage: "vi", sourceUrl: "https://other.test/", timestampMs: null,
      clientMutationId: "00000000-0000-4000-8000-000000000010", savedAt: 1, ownerId: "other" }],
  };
  const uploads = [];
  const sentenceUploads = [];
  const chrome = {
    runtime: {
      getURL: path => `chrome-extension://test/${path}`,
      onMessage: { addListener: callback => { onMessage = callback; } }
    },
    storage: { local: {
      get: async query => typeof query === "string" ? { [query]: storage[query] }
        : Array.isArray(query) ? Object.fromEntries(query.map(key => [key, storage[key]]))
        : Object.fromEntries(Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback])),
      set: async values => Object.assign(storage, values),
      remove: async key => { delete storage[key]; }
    } }
  };
  runInNewContext(readExtension("background.js"), {
    chrome, URL, TextEncoder, Date,
    fetch: async (url, options) => {
      if (String(url).endsWith("/api/auth/session")) return { ok: true, json: async () => ({ session: {
        accessToken: "token", refreshToken: "refresh", expiresAt: Math.floor(Date.now() / 1000) + 3600,
        email: "reader@example.com", userId: "reader"
      } }) };
      if (String(url).endsWith("/api/words") && options.method === "POST") {
        uploads.push(JSON.parse(options.body));
        return { ok: true, json: async () => ({ saved: 1 }) };
      }
      if (String(url).endsWith("/api/sentences") && options.method === "POST") {
        sentenceUploads.push(JSON.parse(options.body));
        return { ok: true, json: async () => ({ sentence: { id: "saved" } }) };
      }
      return { ok: true, json: async () => ({ words: [] }) };
    },
    crypto: { randomUUID: () => "00000000-0000-4000-8000-000000000011" },
  });
  const send = (message, sender) => new Promise(resolve => onMessage(message, sender, resolve));
  const youtube = { tab: { url: "https://www.youtube.com/watch?v=123" } };
  const lesson = { tab: { url: "https://example.com/lesson" } };
  const popup = { url: "chrome-extension://test/popup.html" };
  assert.equal((await send({ type: "save-word", item: { word: "subtle", context: "A subtle difference" } }, youtube)).pending, true);
  assert.equal((await send({ type: "save-selection-sentence", sourceText: "We learn together.",
    translatedText: "Chúng ta học cùng nhau.", sourceLanguage: "en", targetLanguage: "vi" }, lesson)).pending, true);
  assert.equal(storage.savedWords.length, 2);
  assert.equal(storage.pendingSentences.length, 2);
  assert.equal((await send({ type: "sign-in", email: "reader@example.com", password: "password" }, popup)).email, "reader@example.com");
  assert.equal(uploads.length, 0, "ownerless words must wait for the user's choice");
  assert.equal((await send({ type: "auth-state" }, popup)).localWordCount, 1);
  assert.equal((await send({ type: "resolve-local-words", choice: "import" }, popup)).ok, true);
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].words[0].word, "subtle");
  assert.equal(sentenceUploads.length, 1);
  assert.equal(sentenceUploads[0].sourceText, "We learn together.");
  assert.equal(sentenceUploads[0].sourceUrl, "https://example.com/lesson");
  assert.equal(storage.pendingSentences.length, 1);
  assert.equal(storage.pendingSentences[0].ownerId, "other");
  assert.equal(storage.savedWords.length, 1);
  assert.equal(storage.savedWords[0].word, "foreign");
});

test("vocabulary decks follow saved words through local save, move, and listing", async () => {
  let onMessage;
  const storage = { savedWords: [] };
  const chrome = {
    runtime: { getURL: path => `chrome-extension://test/${path}`, onMessage: { addListener: callback => { onMessage = callback; } } },
    storage: { local: {
      get: async query => typeof query === "string" ? { [query]: storage[query] }
        : Array.isArray(query) ? Object.fromEntries(query.map(key => [key, storage[key]]))
        : Object.fromEntries(Object.entries(query).map(([name, fallback]) => [name, storage[name] ?? fallback])),
      set: async values => Object.assign(storage, values)
    } },
    tabs: { query: (_query, callback) => callback([]) }
  };
  runInNewContext(readExtension("background.js"), { chrome, URL, TextEncoder, Date, crypto: require("node:crypto").webcrypto });
  const send = (message, sender) => new Promise(resolve => onMessage(message, sender, resolve));
  const page = { tab: { url: "https://example.com/lesson" } };
  const panel = { url: "chrome-extension://test/vocabulary.html" };

  await send({ type: "save-word", item: { word: "subtle", context: "A subtle difference.", deck: "Lesson one" } }, page);
  assert.equal(storage.savedWords[0].deck, "Lesson one");
  assert.equal((await send({ type: "list-words" }, panel)).words[0].context, "A subtle difference.");
  assert.equal((await send({ type: "move-word", word: "subtle", deck: "My words" }, panel)).ok, true);
  assert.equal(storage.savedWords[0].deck, "My words");
  assert.equal(storage.savedWords[0].context, "A subtle difference.");
  storage.savedWords.push({ ...storage.savedWords[0], partOfSpeech: "adjective", deck: "Other" });
  const ambiguous = await send({ type: "move-word", word: "subtle", deck: "Lesson one", expectedOwnerId: null }, panel);
  assert.match(ambiguous.error, /specific saved word/);
  const moved = await send({ type: "move-word", word: "subtle", deck: "Lesson one", sourceLanguage: "en", targetLanguage: "vi", lemma: "subtle", partOfSpeech: "adjective", expectedOwnerId: null }, page);
  assert.equal(moved.ok, true);
  assert.equal(storage.savedWords[0].deck, "My words");
  assert.equal(storage.savedWords[1].deck, "Lesson one");
  assert.equal((await send({ type: "move-word", word: "subtle", deck: "__new__", sourceLanguage: "en", targetLanguage: "vi", lemma: "subtle", partOfSpeech: "adjective", expectedOwnerId: null }, panel)).ok, true);
  assert.equal(storage.savedWords[1].deck, "__new__");
  const stale = await send({ type: "move-word", word: "subtle", deck: "Other", expectedOwnerId: "different-user" }, panel);
  assert.match(stale.error, /Account changed/);
});

test("page vocabulary lists exact saved terms even when highlighting is disabled", () => {
  let onPageMessage;
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.style = {}; this.classes = new Set(); this.classList = { add: value => this.classes.add(value), remove: value => this.classes.delete(value), contains: value => this.classes.has(value) }; }
    append(...children) { this.children.push(...children); }
    attachShadow() { this.shadowRoot = new Element(); return this.shadowRoot; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    setAttribute() {}
    set textContent(value) { this._text = value; this.children = []; }
    get textContent() { return this._text || ""; }
  }
  const root = new Element();
  const document = {
    documentElement: root, body: { innerText: "The minutes reveal a subtle change, not a system." },
    createElement: () => new Element(),
    createElementNS: (_namespace, name) => { const element = new Element(); element.tagName = name; return element; },
    createTextNode: text => ({ textContent: text }),
    querySelectorAll: () => [], createTreeWalker: () => ({ nextNode: () => false }), addEventListener: () => {}
  };
  const chrome = {
    storage: { sync: { get: (defaults, callback) => callback({ ...defaults, siteMode: "whitelist" }) }, onChanged: { addListener: () => {} } },
    runtime: { getURL: path => `chrome-extension://test/${path}`, onMessage: { addListener: callback => { onPageMessage = callback; } },
      sendMessage: (message, callback) => { if (message.type === "get-highlight-words") callback({ words: ["minutes", "subtle", "minute", "absent"] }); } }
  };
  const window = {}; window.top = window;
  runInNewContext(readExtension("web-content.js"), {
    window, document, chrome, location: { hostname: "example.com" },
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9 }, NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} }, requestAnimationFrame: callback => callback(),
    setTimeout: callback => callback(), innerWidth: 1000, innerHeight: 800
  });
  let result;
  onPageMessage({ type: "get-page-vocabulary" }, {}, value => { result = value; });
  assert.deepEqual(Array.from(result.words), ["minutes", "subtle"]);
});

test("highlight fetches all source terms without loading word details", async () => {
  let onMessage;
  const storage = { session: { accessToken: "token", refreshToken: "refresh", expiresAt: Math.floor(Date.now() / 1000) + 3600, userId: "reader" }, savedWords: [] };
  const requests = [];
  const terms = Array.from({ length: 1203 }, (_, index) => `word${index}`);
  const chrome = {
    runtime: { onMessage: { addListener: callback => { onMessage = callback; } } },
    storage: { local: {
      get: async keys => typeof keys === "string" ? { [keys]: storage[keys] }
        : Array.isArray(keys) ? Object.fromEntries(keys.map(key => [key, storage[key]]))
        : Object.fromEntries(Object.entries(keys).map(([key, fallback]) => [key, storage[key] ?? fallback])),
      set: async values => Object.assign(storage, values),
    } },
  };
  runInNewContext(readExtension("background.js"), {
    chrome, URL, TextEncoder, Date,
    fetch: async url => { requests.push(String(url)); return { ok: true, json: async () => ({ words: terms }) }; },
  });
  const send = () => new Promise(resolve => onMessage(
    { type: "get-highlight-words" }, { tab: { url: "https://example.com/" } }, resolve
  ));
  const first = await send();
  assert.equal(first.words.length, 1203);
  assert.equal(first.words.at(-1), "word1202");
  assert.equal(storage.wordCache.terms.length, 1203);
  assert.deepEqual(Array.from(storage.wordCache.words), []);
  assert.deepEqual(requests, ["http://localhost:3000/api/words?view=terms"]);
  assert.equal((await send()).words.length, 1203);
  assert.equal(requests.length, 1, "fresh term cache should avoid another API call");
});
