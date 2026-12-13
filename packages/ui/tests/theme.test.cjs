const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { runInNewContext } = require("node:vm");
const path = require("node:path");

const code = buildSync({
  entryPoints: [path.join(__dirname, "../src/hooks/use-theme.ts")], bundle: true,
  platform: "node", format: "cjs", external: ["react"], write: false,
}).outputFiles[0].text;

function load(extra = {}) {
  const context = { module: { exports: {} }, exports: {}, require, ...extra };
  runInNewContext(code, context);
  return context.module.exports;
}

test("theme helpers resolve persisted, explicit, system and unavailable storage", () => {
  const server = load();
  assert.equal(server.getActiveTheme(), "light");
  assert.equal(server.applyTheme("study"), "study");

  const values = new Map([["lingora-theme", "study"]]);
  const document = { documentElement: { dataset: {} } };
  const window = Object.assign(new EventTarget(), {
    localStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) },
    matchMedia: () => ({ matches: true }),
  });
  const changes = [];
  window.addEventListener("lingora-theme-change", () => changes.push(document.documentElement.dataset.theme));
  const { getActiveTheme, applyTheme } = load({ Event, document, window });
  assert.equal(getActiveTheme(), "study");
  document.documentElement.dataset.theme = "light";
  assert.equal(getActiveTheme(), "light", "the currently applied theme wins over an older stored value");
  assert.equal(applyTheme("dark"), "dark");
  assert.equal(values.get("lingora-theme"), "dark");
  assert.equal(document.documentElement.dataset.theme, "dark");
  assert.equal(applyTheme("system"), "dark");
  assert.equal(values.has("lingora-theme"), false);
  delete document.documentElement.dataset.theme;
  window.localStorage.getItem = () => { throw new Error("storage unavailable"); };
  assert.equal(getActiveTheme(), "dark");
  window.localStorage.setItem = () => { throw new Error("storage unavailable"); };
  assert.equal(applyTheme("light"), "light");
  assert.equal(document.documentElement.dataset.theme, "light");
  assert.deepEqual(changes, ["dark", "dark", "light"]);
});
