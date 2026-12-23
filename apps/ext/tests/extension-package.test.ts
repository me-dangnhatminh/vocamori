import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { validateExtensionAssets } from '../scripts/extension-assets.ts';
import { createZip, verifyZip } from '../scripts/zip.ts';
const files = new Map<string, Buffer>([
  ['manifest.json', Buffer.from('{}')],
  ['background.js', Buffer.from('fetch("/api/dictionary")')],
]);

test('packaging rejects nested archives by filename and signature, even with a misleading suffix', () => {
  validateExtensionAssets(files);
  for (const path of ['data.ZIP', 'archive.7z', 'dictionary/other.tar.gz', 'data.BR', 'vendor/file.rar']) {
    assert.throws(() => validateExtensionAssets(new Map(files).set(path, Buffer.alloc(0))), /Nested archive/);
  }
  const gzip = gzipSync(Buffer.from('word'));
  const zip = createZip(new Map([['nested', Buffer.from('data')]]));
  for (const buffer of [gzip, zip]) {
    assert.throws(() => validateExtensionAssets(new Map(files).set('image.png', buffer)), /Nested archive/);
  }
  assert.throws(() => validateExtensionAssets(new Map(files).set('dictionary/en_US.txt', gzip)), /compressed/);
});

test('packaging requires a single root manifest', () => {
  const missing = new Map(files);
  missing.delete('manifest.json');
  assert.throws(() => validateExtensionAssets(missing), /manifest/);
  for (const name of ['wrapper/manifest.json', 'MANIFEST.JSON', '../file', '/nested', 'folder\\file']) {
    assert.throws(() => validateExtensionAssets(new Map(files).set(name, Buffer.alloc(0))), /Unsafe/);
  }
});

test('packaging rejects dictionary paths, renamed data and dictionary content in a script', () => {
  for (const [path, text] of [
    ['dictionary/NOTICE.txt', 'notice'],
    ['assets/ipa/data.txt', 'word'],
    ['en_US.txt', 'word'],
    ['asset.dat', 'azidothymidine\t/eɪˌzaɪdəˈθaɪməˌdaɪn/'],
    ['background.js', 'fetch("dictionary/en_US.txt")'],
    ['chunks/index.js', '"Signals a contrast or nuanced concession between two clauses."'],
  ]) {
    assert.throws(() => validateExtensionAssets(new Map(files).set(path, Buffer.from(text))), /server dictionary data/);
  }
});

test('independent ZIP verification detects wrapping, missing entries and changed bytes after packaging', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'vocamori-zip-'));
  try {
    const path = resolve(dir, 'test.zip');
    const original = new Map([
      ['manifest.json', Buffer.from('{}')],
      ['worker.js', Buffer.from('a')],
    ]);
    const check = (entries: Map<string, Buffer>) => {
      writeFileSync(path, createZip(entries));
      verifyZip(path, original);
    };
    check(original);
    assert.throws(() => check(new Map([['package.zip', createZip(original)]])), /listing/);
    assert.throws(() => check(new Map([...original].map(([key, data]) => ['dist/' + key, data]))), /root manifest/);
    assert.throws(() => check(new Map([['manifest.json', Buffer.from('{}')]])), /listing/);
    assert.throws(() => check(new Map(original).set('worker.js', Buffer.from('b'))), /differs/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('server databases cannot leak into extension packages under another name', () => {
  for (const name of ['en-vi.DB', 'local.sqlite3', 'data.sqlite-wal']) {
    assert.throws(() => validateExtensionAssets(new Map(files).set(name, Buffer.alloc(0))), /server database/);
  }
  assert.throws(
    () => validateExtensionAssets(new Map(files).set('asset.dat', Buffer.from('SQLite format 3\0'))),
    /server database/,
  );
});
