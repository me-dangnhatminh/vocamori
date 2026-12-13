import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';

const __dirname = import.meta.dirname;
test('a saved-word response keeps locally available entries when sync fails', async () => {
  let response: { words?: { word: string }[]; online?: boolean; error: string } = {
    words: [{ word: 'retain' }],
    online: false,
    error: 'Service unavailable',
  };
  const chrome = { runtime: { sendMessage: (_message, callback) => callback(response) } };
  const output = buildSync({
    stdin: {
      contents:
        'export { requestSavedWords } from "../src/features/vocabulary/client"; export { requestRuntimeMessage } from "../src/platform/messaging";',
      resolveDir: __dirname,
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
  }).outputFiles[0].text;
  const module = createModuleShim();
  runInNewContext(output, { module, exports: module.exports, chrome });
  const { requestSavedWords, requestRuntimeMessage } = module.exports;
  assert.equal(await requestSavedWords(), response);
  await assert.rejects(requestRuntimeMessage({ type: 'save-word' }), /Service unavailable/);
  response = { error: 'Worker unavailable' };
  await assert.rejects(requestSavedWords(), /Worker unavailable/);
});
