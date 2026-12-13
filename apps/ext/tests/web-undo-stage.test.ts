import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';

const __dirname = import.meta.dirname;
const path = resolve(__dirname, '../../web/src/features/vocabulary/stage-undo-deletion.ts');
const { code } = transformSync(readFileSync(path, 'utf8'), { loader: 'ts', format: 'cjs' });
const moduleShim = createModuleShim();
runInNewContext(code, { module: moduleShim, exports: moduleShim.exports, DOMException });
const { stageUndoDeletion } = moduleShim.exports;

test('staging remains bound to the initiating account across storage operations', async () => {
  const item = { id: 'operation', owner: 'first', kind: 'words', itemId: 'word', label: 'hello', deadline: 5 };
  let owner = 'first';
  let stored = [];
  const base = {
    list: async () => stored,
    put: async (entry) => {
      stored.push(entry);
    },
    remove: async (id, expectedOwner) => {
      stored = stored.filter((entry) => entry.id !== id || entry.owner !== expectedOwner);
    },
  };

  await assert.rejects(
    stageUndoDeletion(item, () => 'second', base),
    /Account changed/,
  );
  await assert.rejects(
    stageUndoDeletion(item, () => owner, {
      ...base,
      list: async () => {
        owner = 'second';
        return [item];
      },
    }),
    /Account changed/,
  );
  assert.equal(stored.length, 0);
  owner = 'first';
  await assert.rejects(
    stageUndoDeletion(item, () => owner, {
      ...base,
      put: async (entry) => {
        stored.push(entry);
        owner = 'second';
      },
    }),
    /Account changed/,
  );
  assert.equal(stored.length, 0, 'An in-flight write must be rolled back if the account changes');
  owner = 'first';
  await stageUndoDeletion(item, () => owner, base);
  await stageUndoDeletion({ ...item, id: 'duplicate' }, () => owner, base);
  assert.equal(stored.length, 1, 'Repeated staging of the same item must stay idempotent');
});
