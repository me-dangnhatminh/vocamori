const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");
const { transformSync } = require("esbuild");

test("Web translation includes a configured model only for SiliconFlow", () => {
  const source = readFileSync(resolve(__dirname, "../../web/src/features/learning-center/translation-preferences.ts"), "utf8");
  const { code } = transformSync(source, { loader: "ts", format: "cjs" });
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports });
  const { translationModel } = module.exports;
  assert.equal(translationModel({ translationEngine: "siliconflow", siliconflowModel: "  model/name  " }).model, "model/name");
  assert.equal(translationModel({ translationEngine: "siliconflow", siliconflowModel: " " }).model, undefined);
  assert.equal(translationModel({ translationEngine: "google", siliconflowModel: "model/name" }).model, undefined);
});
