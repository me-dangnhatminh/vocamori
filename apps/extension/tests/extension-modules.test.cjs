const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { execFileSync } = require("node:child_process");
const { runInNewContext } = require("node:vm");
const { transformSync } = require("esbuild");

function loadFeature(path) {
  const source = readFileSync(resolve(__dirname, "..", "src/features", path), "utf8");
  const { code } = transformSync(source, { loader: "ts", format: "cjs" });
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, URL, Map, String, Array, RegExp });
  return module.exports;
}

test("site rules match only exact domains and their subdomains", () => {
  const { normalizeDomain, siteAllowed } = loadFeature("preferences/site-rules.ts");
  assert.equal(normalizeDomain("HTTPS://Example.COM/lesson"), "example.com");
  assert.equal(normalizeDomain("https://user:pass@example.com"), "");
  assert.equal(siteAllowed("a.example.com", "whitelist", { whitelist: ["example.com"] }), true);
  assert.equal(siteAllowed("badexample.com", "whitelist", { whitelist: ["example.com"] }), false);
  assert.equal(siteAllowed("a.example.com", "blacklist", { blacklist: ["example.com"] }), false);
  assert.equal(siteAllowed("other.com", "blacklist", { blacklist: ["example.com"] }), true);
});

test("page vocabulary matches exact Unicode terms and escapes punctuation", () => {
  const { wordsOnPage } = loadFeature("vocabulary/page-terms.ts");
  const words = wordsOnPage(["minute", "minutes", "C++", "猫"], "The minutes, C++ and 猫 appear here.");
  assert.deepEqual(Array.from(words), ["minutes", "C++", "猫"]);
  assert.deepEqual(Array.from(wordsOnPage(["日本語", "勉強", "本"], "私は日本語を勉強しています")), ["日本語", "勉強"]);
  assert.deepEqual(Array.from(wordsOnPage(["learn"], "We relearn daily")), []);
});

test("vocabulary decks keep stable, case insensitive unique names", () => {
  const { libraryDecks, deckOf, wordKey } = loadFeature("vocabulary/decks.ts");
  const names = libraryDecks(["My words", "Travel", "travel"], [
    { deck: "Lesson one" }, { deck: "Travel" }, { deck: "" },
  ]);
  assert.deepEqual(Array.from(names), ["My words", "Travel", "Lesson one"]);
  assert.equal(deckOf({ deck: "" }), "My words");
  assert.equal(wordKey("E\u0301cole"), wordKey("École"));
});

test("packaging rejects credential values present in a runtime asset", () => {
  const script = resolve(__dirname, "../scripts/package_extension.py");
  assert.throws(() => execFileSync("python3", [script], {
    env: {
      ...process.env,
      VERCEL: "",
      EXTENSION_API_ORIGIN: "http://localhost:3000",
      EXTENSION_API_TOKEN: "Lingora — Bilingual captions",
    },
    stdio: "pipe",
  }), /Refusing to package possible credentials in manifest.json/);
});

test("packaging rejects credentials in the API origin", () => {
  const script = resolve(__dirname, "../scripts/package_extension.py");
  assert.throws(() => execFileSync("python3", [script], {
    env: { ...process.env, VERCEL: "", EXTENSION_API_ORIGIN: "https://user:secret@api.example.test" },
    stdio: "pipe",
  }), /EXTENSION_API_ORIGIN must be an origin/);
});
