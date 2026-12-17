import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const __dirname = import.meta.dirname;
test('CSV export button handles an empty library and downloads the current words with escaped fields', async () => {
  const output = buildSync({
    entryPoints: [resolve(__dirname, '../src/features/vocabulary/export.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
  }).outputFiles[0].text;
  let blob;
  const revoked = [];
  const links = [];
  const context: Record<string, any> = {
    module: createModuleShim(),
    exports: {},
    Blob,
    Date,
    URL: {
      createObjectURL(value) {
        blob = value;
        return 'blob:vocamori';
      },
      revokeObjectURL(value) {
        revoked.push(value);
      },
    },
    document: {
      createElement(tag) {
        assert.equal(tag, 'a');
        const link = {
          clicked: false,
          click() {
            this.clicked = true;
          },
        };
        links.push(link);
        return link;
      },
    },
  };
  runInNewContext(output, context);
  const button: { addEventListener(name: string, callback: () => void): void; click?: () => void } = {
    addEventListener(name, callback) {
      assert.equal(name, 'click');
      this.click = callback;
    },
  };
  let words = [];
  let empty = 0;
  const exported = [];
  context.module.exports.bindVocabularyExport(
    button,
    () => words,
    () => empty++,
    (count) => exported.push(count),
  );
  button.click();
  assert.equal(empty, 1);
  assert.equal(links.length, 0);
  words = [
    {
      word: 'say "hello"',
      translation: 'one, two',
      phonetic: '/hɛloʊ/',
      deck: '',
      context: 'first\nsecond',
      url: 'https://example.com/',
      savedAt: Date.parse('2026-01-02T00:00:00Z'),
    },
  ];
  button.click();
  assert.equal(blob.type, 'text/csv;charset=utf-8');
  assert.equal(
    await blob.text(),
    'Word,Translation,Phonetic,Deck,Context,URL,SavedAt,SRS_Stage\n"say ""hello""","one, two","/hɛloʊ/","My words","first\nsecond","https://example.com/","2026-01-02T00:00:00.000Z","new"',
  );
  assert.equal(links[0].href, 'blob:vocamori');
  assert.match(links[0].download, /^vocamori-vocabulary-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.equal(links[0].clicked, true);
  assert.deepEqual(revoked, ['blob:vocamori']);
  assert.deepEqual(exported, [1]);
});
