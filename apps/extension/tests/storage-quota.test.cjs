const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { resolve } = require("node:path");

const file = resolve(__dirname, "../src/ui/sidepanel/storage-quota.ts");
const bundled = buildSync({ entryPoints: [file], bundle: true, platform: "node", format: "cjs", write: false }).outputFiles[0].text;
const moduleShim = { exports: {} };
new Function("exports", "require", "module", bundled)(moduleShim.exports, require, moduleShim);
const { createStorageQuotaWarning } = moduleShim.exports;

test("storage warning tracks the 80% boundary and updates its language", async () => {
  let used = 799;
  let language = "en";
  const element = { hidden: true, textContent: "" };
  const warning = createStorageQuotaWarning(element, { QUOTA_BYTES: 1000, async getBytesInUse(keys) {
    assert.equal(keys, null);
    return used;
  } }, () => language);
  await warning.refresh();
  assert.equal(element.hidden, true);
  used = 800;
  await warning.refresh();
  assert.equal(element.hidden, false);
  assert.match(element.textContent, /80% full/);
  language = "vi";
  warning.render();
  assert.match(element.textContent, /đầy ít nhất 80%/);
  used = 100;
  await warning.refresh();
  assert.equal(element.hidden, true);
});

test("unavailable quota and stale asynchronous readings do not produce false warnings", async () => {
  const element = { hidden: false, textContent: "old" };
  await createStorageQuotaWarning(element, {}, () => "en").refresh();
  assert.equal(element.hidden, true);
  let resolveFirst;
  let calls = 0;
  const warning = createStorageQuotaWarning(element, { QUOTA_BYTES: 1000, getBytesInUse() {
    return ++calls === 1 ? new Promise(resolve => { resolveFirst = resolve; }) : Promise.resolve(100);
  } }, () => "en");
  const first = warning.refresh();
  await warning.refresh();
  resolveFirst(900);
  await first;
  assert.equal(element.hidden, true);
  await createStorageQuotaWarning(element, { QUOTA_BYTES: 1000, async getBytesInUse() { throw new Error("unavailable"); } }, () => "en").refresh();
  assert.equal(element.hidden, true);
});
