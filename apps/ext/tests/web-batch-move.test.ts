import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const __dirname = import.meta.dirname;
const output = buildSync({
  entryPoints: [resolve(__dirname, '../../web/src/features/vocabulary/move-batch.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  write: false,
}).outputFiles[0].text;
const shim = createModuleShim();
runInNewContext(output, { module: shim, exports: shim.exports, Set, JSON, Error });
const { moveWordBatches } = shim.exports;

test('batch move handles more than 500 selected words with bounded requests', async () => {
  const ids = Array.from({ length: 1001 }, (_, index) => String(index));
  const sizes = [];
  const result = await moveWordBatches(
    ids,
    'Target',
    'token',
    () => true,
    async (_url, options) => {
      const body = JSON.parse(options.body);
      sizes.push(body.ids.length);
      return { ok: true, json: async () => ({ ids: [...body.ids, 'not-requested'] }) };
    },
  );
  assert.deepEqual(sizes, [500, 500, 1]);
  assert.deepEqual(Array.from(result.moved), ids);
  assert.equal(result.error, undefined);
});

test('batch move retains completed IDs and stops after account change', async () => {
  const ids = Array.from({ length: 501 }, (_, index) => String(index));
  let active = true;
  let calls = 0;
  const result = await moveWordBatches(
    ids,
    'Target',
    'token',
    () => active,
    async (_url, options) => {
      calls++;
      active = false;
      return { ok: true, json: async () => ({ ids: JSON.parse(options.body).ids }) };
    },
  );
  assert.equal(calls, 1);
  assert.equal(result.moved.length, 500);
  assert.equal(result.error, 'Account changed');
});

test('batch move reports partial completion when a later request fails', async () => {
  const ids = Array.from({ length: 501 }, (_, index) => String(index));
  let calls = 0;
  const result = await moveWordBatches(
    ids,
    'Target',
    'token',
    () => true,
    async (_url, options) => {
      calls++;
      return calls === 1
        ? { ok: true, json: async () => ({ ids: JSON.parse(options.body).ids }) }
        : { ok: false, json: async () => ({ error: 'Temporarily unavailable' }) };
    },
  );
  assert.equal(result.moved.length, 500);
  assert.equal(result.error, 'Temporarily unavailable');
});
