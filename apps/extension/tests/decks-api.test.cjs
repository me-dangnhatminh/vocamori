const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");
const { transformSync } = require("esbuild");

function loadServer(account) {
  const source = readFileSync(resolve(__dirname, "../../web/src/features/learning-center/decks-server.ts"), "utf8")
    .replace('import { userClient } from "../../lib/supabase/server";',
      "const userClient = async () => globalThis.account;");
  const { code } = transformSync(source, { loader: "ts", format: "cjs" });
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, account, Request, Response });
  return module.exports;
}

test("deck rename and delete validate names then call one owner-scoped RPC each", async () => {
  const calls = [];
  const account = { userId: "reader", database: { async rpc(name, args) {
    calls.push([name, args]);
    return { data: name === "rename_deck" ? { name: "Travel" } : { movedWords: 12 }, error: null };
  } } };
  const { handleRenameDeckRequest, handleDeleteDeckRequest } = loadServer(account);
  const request = (method, body) => new Request("http://localhost/api/decks", { method, body: JSON.stringify(body) });
  assert.equal((await handleRenameDeckRequest(request("PATCH", { oldName: "My words", newName: "Other" }))).status, 400);
  assert.equal((await handleDeleteDeckRequest(request("DELETE", { name: "my words" }))).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await handleRenameDeckRequest(request("PATCH", { oldName: " Trips ", newName: " Travel " }))).status, 200);
  assert.equal((await handleDeleteDeckRequest(request("DELETE", { name: " Travel " }))).status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["rename_deck", { p_old_name: "Trips", p_new_name: "Travel" }],
    ["delete_deck", { p_name: "Travel" }],
  ]);
});

test("deck mutation returns account and conflict errors without calling another table", async () => {
  const { handleRenameDeckRequest, handleDeleteDeckRequest } = loadServer(null);
  const request = (method, body) => new Request("http://localhost/api/decks", { method, body: JSON.stringify(body) });
  assert.equal((await handleRenameDeckRequest(request("PATCH", { oldName: "A", newName: "B" }))).status, 401);
  assert.equal((await handleDeleteDeckRequest(request("DELETE", { name: "A" }))).status, 401);
  const account = { userId: "reader", database: { async rpc() { return { data: null, error: { code: "23505" } }; } } };
  assert.equal((await loadServer(account).handleRenameDeckRequest(request("PATCH", { oldName: "A", newName: "B" }))).status, 409);
});
