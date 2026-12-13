import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const __dirname = import.meta.dirname;
const output = buildSync({
  entryPoints: [resolve(__dirname, '../src/features/practice/queue.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  write: false,
}).outputFiles[0].text;
const shim = createModuleShim();
runInNewContext(output, { module: shim, exports: shim.exports });
const { selectSidePanelPracticeQueue } = shim.exports;

test('practice snapshots the selected Deck and excludes known words, including the fallback queue', () => {
  const future = Date.now() + 86400000;
  const words = [
    { word: 'due', deck: 'A', srs: { stage: 'review', dueAt: 1 } },
    { word: 'new', deck: 'A', srs: { stage: 'new' } },
    { word: 'future', deck: 'A', srs: { stage: 'review', dueAt: future } },
    { word: 'still due', deck: 'B', srs: { stage: 'review', dueAt: 1 } },
    { word: 'KNOWN', deck: 'A', srs: { stage: 'review', dueAt: 1 } },
  ];
  const queue = selectSidePanelPracticeQueue(words, 'A', ['known']);
  assert.deepEqual(
    Array.from(queue, (item: { word: string }) => item.word),
    ['due', 'new'],
  );
  for (const word of queue) word.srs = { stage: 'review', dueAt: future };
  assert.deepEqual(
    Array.from(queue, (item: { word: string }) => item.word),
    ['due', 'new'],
  );
  assert.deepEqual(
    Array.from(selectSidePanelPracticeQueue(words, 'A', ['known']), (item: { word: string }) => item.word),
    ['due', 'new', 'future'],
  );
  assert.equal(selectSidePanelPracticeQueue(words, 'missing', []).length, 0);
});
