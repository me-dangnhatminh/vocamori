const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");
const { transformSync } = require("esbuild");

function loader(fetch) {
  const source = readFileSync(resolve(__dirname, "../../web/src/features/learning-center/load-words.ts"), "utf8");
  const { code } = transformSync(source, { loader: "ts", format: "cjs" });
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, fetch, URLSearchParams });
  return module.exports.loadSavedWords;
}

test("Web vocabulary loader follows cursors and rejects a longer cursor cycle", async () => {
  const responses = ["first", "second", "first"];
  let calls = 0;
  const load = loader(async () => ({ ok: true, async json() { return { words: [], nextCursor: responses[calls++] }; } }));
  await assert.rejects(load({}), /Invalid vocabulary pagination/);
  assert.equal(calls, 3);
});

test("Web vocabulary loader preserves all pages of a finite snapshot", async () => {
  const responses = [{ words: [{ id: "first" }], nextCursor: "next" }, { words: [{ id: "second" }], nextCursor: null }];
  let calls = 0;
  const load = loader(async () => ({ ok: true, async json() { return responses[calls++]; } }));
  assert.deepEqual(JSON.parse(JSON.stringify(await load({}))), [{ id: "first" }, { id: "second" }]);
});
