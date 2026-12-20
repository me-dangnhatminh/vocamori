import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, resolve } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { validateExtensionAssets } from '../scripts/extension-assets.ts';
import { createZip, verifyZip } from '../scripts/zip.ts';
import { US_IPA_PATH } from '../src/features/dictionary/local-ipa.ts';

const notice = posix.join(posix.dirname(US_IPA_PATH), 'NOTICE.txt');
const files = new Map<string, Buffer>([
  ['manifest.json', Buffer.from('{}')],
  ['background.js', Buffer.from(US_IPA_PATH)],
  [US_IPA_PATH, readFileSync(resolve(import.meta.dirname, '../public', US_IPA_PATH))],
  [notice, readFileSync(resolve(import.meta.dirname, '../public', notice))],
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
  assert.throws(() => validateExtensionAssets(new Map(files).set(US_IPA_PATH, gzip)), /compressed/);
});

test('packaging requires the original IPA, notice, worker reference and a single root manifest', () => {
  for (const path of [US_IPA_PATH, notice, 'manifest.json']) {
    const missing = new Map(files);
    missing.delete(path);
    assert.throws(() => validateExtensionAssets(missing), /dictionary|manifest/);
  }
  assert.throws(
    () => validateExtensionAssets(new Map(files).set(US_IPA_PATH, Buffer.from('incomplete'))),
    /modified dictionary/,
  );
  assert.throws(
    () => validateExtensionAssets(new Map(files).set('background.js', Buffer.from(US_IPA_PATH + '.gz'))),
    /worker must load/,
  );
  for (const name of ['wrapper/manifest.json', 'MANIFEST.JSON', '../file', '/nested', 'folder\\file']) {
    assert.throws(() => validateExtensionAssets(new Map(files).set(name, Buffer.alloc(0))), /Unsafe/);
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
