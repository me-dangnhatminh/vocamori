const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");
const { transformSync } = require("esbuild");

function loadServer(account) {
  const file = resolve(__dirname, "../../web/src/features/vocabulary/server.ts");
  const source = readFileSync(file, "utf8").replace(
    'import { userClient } from "../../lib/supabase/server";',
    "const userClient = async () => globalThis.account;",
  );
  const { code } = transformSync(source, { loader: "ts", format: "cjs" });
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, Request, Response, URL, account });
  return module.exports;
}

test("terms view reads every page using only the source word column", async () => {
  const rows = Array.from({ length: 1203 }, (_, index) => ({ word: `word${index}` }));
  const selections = [];
  const ranges = [];
  const query = {
    select(column) { selections.push(column); return this; },
    eq() { return this; },
    order() { return this; },
    async range(start, end) { ranges.push([start, end]); return { data: rows.slice(start, end + 1), error: null }; },
  };
  const { handleListWordsRequest } = loadServer({ userId: "reader", database: { from: () => query } });
  const response = await handleListWordsRequest(new Request("http://localhost:3000/api/words?view=terms"));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.words.length, 1203);
  assert.equal(result.words.at(-1), "word1202");
  assert.deepEqual(selections, ["word", "word"]);
  assert.deepEqual(ranges, [[0, 999], [1000, 1999]]);
});

test("deleting by word scopes the query to the current user", async () => {
  const filters = [];
  const query = {
    delete() { return this; },
    eq(column, value) { filters.push([column, value]); return this; },
    then(resolve) { resolve({ error: null }); },
  };
  const { handleDeleteWordByNameRequest } = loadServer({ userId: "reader", database: { from: () => query } });
  const response = await handleDeleteWordByNameRequest(new Request("http://localhost:3000/api/words", {
    method: "DELETE", body: JSON.stringify({ word: " Minutes " }),
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(filters, [["user_id", "reader"], ["normalized_word", "minutes"]]);
});
