const { test } = require("node:test");
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");
const { buildSync } = require("esbuild");

test("a saved-word response keeps locally available entries when sync fails", async () => {
  let response = { words: [{ word: "retain" }], online: false, error: "Service unavailable" };
  const chrome = { runtime: { sendMessage: (_message, callback) => callback(response) } };
  const output = buildSync({ entryPoints: [resolve(__dirname, "../src/shared/messaging.ts")], bundle: true, write: false, platform: "node", format: "cjs" }).outputFiles[0].text;
  const module = { exports: {} };
  runInNewContext(output, { module, exports: module.exports, chrome });
  const { requestSavedWords, requestRuntimeMessage } = module.exports;
  assert.equal(await requestSavedWords(), response);
  await assert.rejects(requestRuntimeMessage({ type: "save-word" }), /Service unavailable/);
  response = { error: "Worker unavailable" };
  await assert.rejects(requestSavedWords(), /Worker unavailable/);
});
