const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");

const root = resolve(__dirname, "../../..");
const source = buildSync({ entryPoints: [resolve(root, "apps/web/src/features/learning-center/studio-bridge.ts")],
  bundle: true, write: false, format: "cjs", platform: "browser" }).outputFiles[0].text;

test("Studio rejects transfers with absent, malformed or expired expiry timestamps", () => {
  const shim = { exports: {} };
  runInNewContext(source, { module: shim, exports: shim.exports, URL, Date });
  const transfer = { videoId: "abcdefghijk", language: "en", positionMs: 12000,
    cues: [{ startMs: 1000, endMs: 3000, sourceText: "Hello" }], truncated: false };
  const parse = shim.exports.parseStudioCaptionSnapshot;
  assert.equal(parse({ transfer }, 1000), null);
  assert.equal(parse({ transfer, expiresAt: "2000" }, 1000), null);
  assert.equal(parse({ transfer, expiresAt: 2000 }, 2000), null);
  assert.equal(parse({ transfer, expiresAt: 2000 }, 1999).data.videoId, transfer.videoId);
});
