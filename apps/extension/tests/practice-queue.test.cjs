const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");

const output = buildSync({ entryPoints: [resolve(__dirname, "../src/features/practice/queue.ts")], bundle: true, format: "cjs", platform: "node", write: false }).outputFiles[0].text;
const shim = { exports: {} };
runInNewContext(output, { module: shim, exports: shim.exports });
const { selectSidePanelPracticeQueue } = shim.exports;

test("practice snapshots the selected Deck and excludes known words, including the fallback queue", () => {
  const future = Date.now() + 86400000;
  const words = [
    { word: "due", deck: "A", srs: { stage: "review", dueAt: 1 } },
    { word: "new", deck: "A", srs: { stage: "new" } },
    { word: "future", deck: "A", srs: { stage: "review", dueAt: future } },
    { word: "still due", deck: "B", srs: { stage: "review", dueAt: 1 } },
    { word: "KNOWN", deck: "A", srs: { stage: "review", dueAt: 1 } },
  ];
  const queue = selectSidePanelPracticeQueue(words, "A", ["known"]);
  assert.deepEqual(Array.from(queue, item => item.word), ["due", "new"]);
  for (const word of queue) word.srs = { stage: "review", dueAt: future };
  assert.deepEqual(Array.from(queue, item => item.word), ["due", "new"]);
  assert.deepEqual(Array.from(selectSidePanelPracticeQueue(words, "A", ["known"]), item => item.word), ["due", "new", "future"]);
  assert.equal(selectSidePanelPracticeQueue(words, "missing", []).length, 0);
});
