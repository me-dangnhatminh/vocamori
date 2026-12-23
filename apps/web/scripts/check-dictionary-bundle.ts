// Audit the unpacked build output before upload. The Next trace alone cannot
// prove which function received a file or whether it was also copied to static.
import assert from 'node:assert/strict';
import { openSync, closeSync, readSync, readFileSync, realpathSync, statSync, readdirSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { dictionaryPin, type ReleasePin } from '../../../scripts/dictionary-mode.ts';
import { verifyRelease } from './dictionary-release.ts';
import { verifySnapshot } from '@vocamori/dictionary/snapshot';

function hasFileHeader(path: string, header: Buffer) {
  const fd = openSync(path, 'r');
  try {
    const bytes = Buffer.alloc(header.length);
    return readSync(fd, bytes, 0, bytes.length, 0) === bytes.length && bytes.equals(header);
  } finally {
    closeSync(fd);
  }
}

export function checkBundle(output: string, pin: ReleasePin | 'sample-1' | null) {
  const root = realpathSync(output);
  const lookup = join(root, 'functions', 'api', 'dictionary.func');
  assert(statSync(lookup).isDirectory(), 'Missing lookup function');
  const directories: string[] = [];
  const active = new Set<string>();
  const ipaDirectory = join('packages', 'dictionary', 'data', 'ipa');
  const ipaFiles = ['en_US.txt', 'NOTICE.txt'].map((name) => {
    const relativePath = join(ipaDirectory, name);
    const bytes = readFileSync(resolve(import.meta.dirname, '../../..', relativePath));
    return { relativePath, bytes, header: bytes.subarray(0, 32) };
  });
  const bundledIpa = new Set<string>();
  const sqliteHeader = Buffer.from('SQLite format 3\0');
  let functionBytes = 0;
  function walk(path: string) {
    const target = realpathSync(path);
    const local = relative(root, target);
    assert(!local.startsWith('..' + sep) && local !== '..' && !active.has(target), 'External link or cycle in output');
    const stat = statSync(target);
    if (stat.isDirectory()) {
      if (path.endsWith(join(sep, 'data', 'dictionary'))) {
        assert(path.startsWith(lookup + sep), 'Dictionary outside lookup function');
        directories.push(path);
      }
      active.add(target);
      for (const name of readdirSync(path)) walk(join(path, name));
      active.delete(target);
    } else {
      assert(stat.isFile(), 'Unexpected bundle object');
      if (path.startsWith(lookup + sep)) functionBytes += stat.size;
      if (
        /\.(?:db|sqlite3?)(?:-(?:wal|shm|journal))?$/i.test(path) ||
        (stat.size >= sqliteHeader.length && hasFileHeader(path, sqliteHeader))
      ) {
        assert(
          directories.some((dir) => path === join(dir, 'en-vi.db') || path === join(dir, 'vi-en.db')),
          'Unbundled or duplicate SQLite file',
        );
      }
      for (const { relativePath, bytes, header } of ipaFiles) {
        if (path.endsWith(sep + relativePath) || (stat.size >= header.length && hasFileHeader(path, header))) {
          assert.equal(path, join(lookup, relativePath), 'IPA outside lookup function or unexpected IPA path');
          assert(readFileSync(path).equals(bytes), 'Unexpected IPA file contents');
          bundledIpa.add(path);
        }
      }
    }
  }
  for (const entry of ['functions', 'static']) walk(join(root, entry));
  assert.equal(directories.length, pin ? 1 : 0, 'Unexpected dictionary package count');
  assert.equal(bundledIpa.size, ipaFiles.length, 'Missing lookup IPA data or notice');
  if (pin === 'sample-1') verifySnapshot(directories[0], pin);
  else if (pin) verifyRelease(directories[0], pin);
  return { datasetVersion: typeof pin === 'string' ? pin : (pin?.datasetVersion ?? null), functionBytes };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [output, mode] = process.argv.slice(2);
  if (!output || !['sample-1', 'release', 'off'].includes(mode)) throw Error('Expected OUTPUT off|sample-1|release');
  if (mode === 'release' && !dictionaryPin) throw Error('Release pin required');
  console.log(checkBundle(resolve(output), mode === 'release' ? dictionaryPin : mode === 'sample-1' ? mode : null));
}
