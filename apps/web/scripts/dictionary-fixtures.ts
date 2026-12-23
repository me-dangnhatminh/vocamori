import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';

import type { FixtureVersion } from '../src/features/dictionary/probe-config.ts';
import { fingerprint } from '@vocamori/dictionary/probe-storage';

const notice = 'VocaMori. Original English–Vietnamese test examples only. No third-party dictionary data.\n';
const schemaVersion = '1';
// A single block per direction is enough to distinguish an exact hit from a nearby miss.
export function buildDictionaryFixture(directory: string, datasetVersion: FixtureVersion) {
  mkdirSync(directory);
  const entries = [
    { direction: 'en-vi', word: 'light', group: 'n', text: datasetVersion === 'fixture-1' ? 'ánh sáng' : 'đèn' },
    { direction: 'vi-en', word: 'phát triển', group: 'v', text: 'develop' },
  ];
  const files = entries.map(({ direction, word, group, text }) => {
    const filename = direction + '.db';
    const path = join(directory, filename);
    const db = new DatabaseSync(path);
    try {
      db.exec(`
        PRAGMA journal_mode=DELETE;
        BEGIN;
        CREATE TABLE blocks (id INTEGER PRIMARY KEY, first TEXT UNIQUE NOT NULL, payload BLOB NOT NULL);
        CREATE TABLE forms (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
      `);
      const meta = db.prepare('INSERT INTO meta VALUES (?, ?)');
      for (const [key, value] of Object.entries({ schemaVersion, datasetVersion, direction })) meta.run(key, value);
      const block = { [word]: [{ lemma: word, group, text }] };
      db.prepare('INSERT INTO blocks (first, payload) VALUES (?, ?)').run(word, gzipSync(JSON.stringify(block)));
      db.exec('COMMIT');
      if (db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok') throw new Error('Invalid fixture');
    } finally {
      db.close();
    }
    return { filename, direction, entries: 1, ...fingerprint(path) };
  });
  const noticePath = join(directory, 'NOTICE.txt');
  writeFileSync(noticePath, notice);
  const manifest = {
    schemaVersion,
    datasetVersion,
    builtAt: new Date().toISOString(),
    source: 'VocaMori test fixtures',
    license: 'Internal testing only',
    notice: { filename: 'NOTICE.txt', ...fingerprint(noticePath) },
    blockSize: 1,
    files,
  };
  writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}
