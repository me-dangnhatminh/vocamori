import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
import { createModuleShim } from '../../../scripts/testing/module-shim';

const { outputFiles } = buildSync({
  entryPoints: [resolve(import.meta.dirname, '../src/content/web/expand-selection.ts')],
  loader: { '.css': 'text' },
  bundle: true,
  write: false,
  format: 'cjs',
});
const loaded = createModuleShim();
runInNewContext(outputFiles[0].text, { module: loaded, exports: loaded.exports });
const { selectionTargets } = loaded.exports;

function expand(text: string, selection: string, language = 'en') {
  const start = text.lastIndexOf(selection);
  assert.ok(start >= 0);
  const targets = selectionTargets(text, { start, end: start + selection.length }, language);
  return (key: string) => targets[key] && text.slice(targets[key].start, targets[key].end);
}

test('an expansion uses the selected occurrence and keeps exact text offsets through Unicode, spaces and punctuation', () => {
  const paragraph = '🌿 They put off the first trip.   They put   off the meeting until next week.\n  ';
  const choose = expand(paragraph, 'off');
  assert.equal(choose('left'), 'put   off');
  assert.equal(choose('phrase'), 'put   off');
  assert.equal(choose('right'), 'off the');
  assert.equal(choose('sentence'), 'They put   off the meeting until next week.');
  assert.equal(choose('paragraph'), paragraph.trim());
  assert.equal(expand(paragraph, 'put   off')('phrase'), undefined);
});

test('expansion restores complete words and recognizes Vietnamese phrases across whitespace', () => {
  const text = 'Ngồi bên bờ\tsông.';
  const choose = expand(text, 'sông', 'vi');
  assert.equal(choose('phrase'), 'bờ\tsông');
  assert.equal(choose('right'), undefined);
  assert.equal(expand('early morning', 'morn')('right'), 'morning');
  assert.equal(expand('early morning', 'arly')('left'), 'early');
  assert.equal(expand('put off. Turn off the light.', 'off')('phrase'), undefined);
});

test('the normalized selection limit applies separately to sentences and paragraphs', () => {
  const text = 'Quick read. ' + 'X'.repeat(2001);
  const choose = expand(text, 'read');
  assert.equal(choose('sentence'), 'Quick read.');
  assert.equal(choose('right'), undefined);
  assert.equal(choose('paragraph'), undefined);
  const full = 'a' + ' '.repeat(2001) + 'b';
  assert.equal(expand(full, 'b')('paragraph'), full);
  assert.equal(expand('A short paragraph.', 'A short paragraph.')('paragraph'), undefined);
});
