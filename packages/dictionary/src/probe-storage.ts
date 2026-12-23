import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { types } from 'node:util';
import { gunzipSync } from 'node:zlib';
import type { Direction } from './snapshot.ts';

export type FixtureVersion = 'fixture-1' | 'fixture-2';
type FixtureSense = { lemma: string; group: 'n' | 'v'; text: string };

export function fingerprint(path: string) {
  const bytes = readFileSync(path);
  return { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}

function verifyFile(path: string, expected: { bytes: number; sha256: string }) {
  const actual = fingerprint(path);
  if (actual.bytes !== expected.bytes || actual.sha256 !== expected.sha256) throw new Error('Invalid fixture file');
}

// The probe intentionally supports only one small gzip block per direction.
export function readFixture(directory: string, version: FixtureVersion, direction: Direction) {
  const manifest = JSON.parse(readFileSync(join(directory, 'manifest.json'), 'utf8'));
  if (manifest.schemaVersion !== '1' || manifest.datasetVersion !== version || manifest.blockSize !== 1) {
    throw new Error('Unexpected fixture version');
  }
  const filename = direction === 'en-vi' ? 'en-vi.db' : 'vi-en.db';
  const file = manifest.files.find((item: { filename: string }) => item.filename === filename);
  if (file?.direction !== direction || file.entries !== 1) throw new Error('Unexpected fixture direction');
  const path = join(directory, filename);
  verifyFile(path, file);
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    if (
      db.prepare('PRAGMA journal_mode').get()?.journal_mode !== 'delete' ||
      db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok'
    )
      throw new Error('Invalid fixture database');
    const meta = db.prepare('SELECT value FROM meta WHERE key = ?');
    for (const [key, value] of Object.entries({ schemaVersion: '1', datasetVersion: version, direction })) {
      if (meta.get(key)?.value !== value) throw new Error('Invalid fixture metadata');
    }
    const rows = db.prepare('SELECT first, payload FROM blocks LIMIT 2').all();
    const row = rows[0];
    if (rows.length !== 1 || typeof row.first !== 'string' || !types.isUint8Array(row.payload)) {
      throw new Error('Invalid fixture block');
    }
    const block = JSON.parse(gunzipSync(row.payload, { maxOutputLength: 4096 }).toString('utf8'));
    const senses = block[row.first];
    const sense: FixtureSense = senses?.[0];
    if (
      Object.keys(block).length !== 1 ||
      !Array.isArray(senses) ||
      senses.length !== 1 ||
      sense?.lemma !== row.first ||
      (sense.group !== 'n' && sense.group !== 'v') ||
      typeof sense.text !== 'string' ||
      !sense.text.trim()
    )
      throw new Error('Invalid fixture sense');
    return { lemma: sense.lemma, group: sense.group, text: sense.text };
  } finally {
    db.close();
  }
}

export function verifyFixture(directory: string, version: FixtureVersion) {
  const manifest = JSON.parse(readFileSync(join(directory, 'manifest.json'), 'utf8'));
  if (readdirSync(directory).length !== 4) throw new Error('Unexpected dictionary files');
  if (manifest.files.length !== 2 || manifest.notice.filename !== 'NOTICE.txt')
    throw new Error('Invalid fixture manifest');
  verifyFile(join(directory, 'NOTICE.txt'), manifest.notice);
  readFixture(directory, version, 'en-vi');
  readFixture(directory, version, 'vi-en');
}
