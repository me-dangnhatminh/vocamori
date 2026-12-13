import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';

const __dirname = import.meta.dirname;
function loadServer(account) {
  const source = readFileSync(resolve(__dirname, '../../web/src/features/vocabulary/decks-server.ts'), 'utf8').replace(
    /import\s+\{\s*userClient\s*\}\s+from\s+['"]\.\.\/\.\.\/lib\/supabase\/server['"];?/,
    'const userClient = async () => globalThis.account;',
  );
  const { code } = transformSync(source, { loader: 'ts', format: 'cjs' });
  const module = createModuleShim();
  runInNewContext(code, { module, exports: module.exports, account, Request, Response });
  return module.exports;
}

test('deck list reads aggregate counts in one RPC and keeps empty decks', async () => {
  const calls = [];
  const account = {
    userId: 'reader',
    database: {
      async rpc(name) {
        calls.push(name);
        return {
          data: [
            { name: 'My words', word_count: 2001 },
            { name: 'Empty', word_count: 0 },
          ],
          error: null,
        };
      },
    },
  };
  const { handleListDecksRequest } = loadServer(account);
  const response = await handleListDecksRequest(new Request('http://localhost/api/decks'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    decks: [
      { name: 'My words', wordCount: 2001 },
      { name: 'Empty', wordCount: 0 },
    ],
  });
  assert.deepEqual(calls, ['list_decks_with_counts']);
});

test('deck list requires a session and reports aggregation failure', async () => {
  const request = new Request('http://localhost/api/decks');
  assert.equal((await loadServer(null).handleListDecksRequest(request)).status, 401);
  const account = {
    userId: 'reader',
    database: {
      async rpc() {
        return { data: null, error: { code: 'XX000' } };
      },
    },
  };
  assert.equal((await loadServer(account).handleListDecksRequest(request)).status, 503);
});

test('deck rename and delete validate names then call one owner-scoped RPC each', async () => {
  const calls = [];
  const account = {
    userId: 'reader',
    database: {
      async rpc(name, args) {
        calls.push([name, args]);
        return { data: name === 'rename_deck' ? { name: 'Travel' } : { movedWords: 12 }, error: null };
      },
    },
  };
  const { handleRenameDeckRequest, handleDeleteDeckRequest } = loadServer(account);
  const request = (method, body) => new Request('http://localhost/api/decks', { method, body: JSON.stringify(body) });
  assert.equal(
    (await handleRenameDeckRequest(request('PATCH', { oldName: 'My words', newName: 'Other' }))).status,
    400,
  );
  assert.equal((await handleDeleteDeckRequest(request('DELETE', { name: 'my words' }))).status, 400);
  assert.equal(calls.length, 0);
  assert.equal(
    (await handleRenameDeckRequest(request('PATCH', { oldName: ' Trips ', newName: ' Travel ' }))).status,
    200,
  );
  assert.equal((await handleDeleteDeckRequest(request('DELETE', { name: ' Travel ' }))).status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['rename_deck', { p_old_name: 'Trips', p_new_name: 'Travel' }],
    ['delete_deck', { p_name: 'Travel' }],
  ]);
});

test('deck mutation returns account and conflict errors without calling another table', async () => {
  const { handleRenameDeckRequest, handleDeleteDeckRequest } = loadServer(null);
  const request = (method, body) => new Request('http://localhost/api/decks', { method, body: JSON.stringify(body) });
  assert.equal((await handleRenameDeckRequest(request('PATCH', { oldName: 'A', newName: 'B' }))).status, 401);
  assert.equal((await handleDeleteDeckRequest(request('DELETE', { name: 'A' }))).status, 401);
  const account = {
    userId: 'reader',
    database: {
      async rpc() {
        return { data: null, error: { code: '23505' } };
      },
    },
  };
  assert.equal(
    (await loadServer(account).handleRenameDeckRequest(request('PATCH', { oldName: 'A', newName: 'B' }))).status,
    409,
  );
});
