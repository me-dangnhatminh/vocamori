import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';

const __dirname = import.meta.dirname;
function loader(fetch) {
  const source = readFileSync(resolve(__dirname, '../../web/src/features/vocabulary/load-words.ts'), 'utf8');
  const { code } = transformSync(source, { loader: 'ts', format: 'cjs' });
  const module = createModuleShim();
  runInNewContext(code, { module, exports: module.exports, fetch, URLSearchParams });
  return module.exports.loadSavedWords;
}

test('Web vocabulary loader follows cursors and rejects a longer cursor cycle', async () => {
  const responses = ['first', 'second', 'first'];
  let calls = 0;
  const load = loader(async () => ({
    ok: true,
    async json() {
      return { words: [], nextCursor: responses[calls++] };
    },
  }));
  await assert.rejects(load({}), /Invalid vocabulary pagination/);
  assert.equal(calls, 3);
});

test('Web vocabulary loader preserves all pages of a finite snapshot', async () => {
  const responses = [
    { words: [{ id: 'first' }], nextCursor: 'next' },
    { words: [{ id: 'second' }], nextCursor: null },
  ];
  let calls = 0;
  const load = loader(async () => ({
    ok: true,
    async json() {
      return responses[calls++];
    },
  }));
  assert.deepEqual(JSON.parse(JSON.stringify(await load({}))), [{ id: 'first' }, { id: 'second' }]);
});
