const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");

const output = buildSync({ entryPoints: [resolve(__dirname, "../src/ui/practice-queue.ts")], bundle: true, format: "cjs", platform: "node", write: false }).outputFiles[0].text;
const shim = { exports: {} };
runInNewContext(output, { module: shim, exports: shim.exports });
const { createPracticeQueue } = shim.exports;

test("practice snapshots all due words in the chosen deck even after grading", () => {
  const words = [
    { id: "a", deck: "A", due: true }, { id: "b", deck: "A", due: true },
    { id: "c", deck: "A", due: true }, { id: "d", deck: "B", due: true },
    { id: "e", deck: "A", due: false },
  ];
  const queue = createPracticeQueue(words, word => word.deck === "A", word => word.due);
  const visited = [];
  for (const word of queue) {
    visited.push(word.id);
    word.due = false;
  }
  assert.deepEqual(visited, ["a", "b", "c"]);
  assert.deepEqual(Array.from(createPracticeQueue(words, word => word.deck === "A", word => word.due), word => word.id), ["a", "b", "c", "e"]);
  assert.equal(createPracticeQueue(words, word => word.deck === "missing", word => word.due).length, 0);
});
