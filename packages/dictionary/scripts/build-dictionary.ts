import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { dictionaryParts, meaningGroup } from '@vocamori/shared';
import { fingerprint } from '../src/probe-storage.ts';
import {
  blockSize,
  schemaVersion,
  verifySnapshot,
  compareKeys,
  normalizeKey,
  decodeBlock,
  type Direction,
  type Row,
} from '../src/snapshot.ts';

type FormRule = { target: string; priority?: 0 | 1; posMask?: readonly string[] };
export type FormEntry = string | FormRule;
export type Source = { entries: [string, string, string][]; forms?: Record<string, FormEntry> };
export type Inputs = Record<Direction, Source>;

function normalizeForm(entry: FormEntry): { target: string; priority: 0 | 1; posMask: string | null } {
  if (typeof entry === 'string') return { target: normalizeKey(entry), priority: 0, posMask: null };
  const target = normalizeKey(entry.target);
  const priority: 0 | 1 = entry.priority === 1 ? 1 : 0;
  let posMask: string | null = null;
  if (entry.posMask?.length) {
    const parts = [...new Set(entry.posMask.map((p) => meaningGroup(p)))].filter((p) =>
      Object.hasOwn(dictionaryParts, p),
    );
    if (parts.length) posMask = parts.sort().join(',');
  }
  return { target, priority, posMask };
}

function buildFile(directory: string, direction: Direction, datasetVersion: string, source: Source) {
  const filename = direction + '.db',
    path = join(directory, filename);
  const entries = new Map<string, Row[1]>();
  const seenClauses = new Map<string, Set<string>>();
  let empty = 0,
    duplicates = 0;
  for (const [word, pos, raw] of source.entries) {
    const key = normalizeKey(word),
      group = meaningGroup(pos),
      text = raw.trim().normalize('NFC').replace(/\s+/gu, ' ');
    if (!text || !key || key.length > 100) {
      empty++;
      continue;
    }
    const norm = text.toLowerCase().replace(/\.$/u, '');
    const clauseKey = key + '\0' + group;
    const seen = seenClauses.get(clauseKey) ?? new Set<string>();
    const values = entries.get(key) ?? [];
    if (seen.has(norm)) {
      duplicates++;
      continue;
    }
    seen.add(norm);
    // Record short leading clauses so supplemental single-word translations don't duplicate primary glosses.
    for (const part of norm.split(/[;,]/u)) {
      const trimmed = part.trim();
      if (trimmed) seen.add(trimmed);
    }
    seenClauses.set(clauseKey, seen);
    values.push([group, text]);
    entries.set(key, values);
  }
  const rows = [...entries].sort(([a], [b]) => compareKeys(a, b));
  const forms = new Map(
    Object.entries(source.forms ?? {}).map(([k, v]) => [normalizeKey(k), normalizeForm(v)] as const),
  );
  const db = new DatabaseSync(path);
  try {
    db.exec(`PRAGMA page_size=1024; PRAGMA journal_mode=DELETE; BEGIN;
 CREATE TABLE blocks(id INTEGER PRIMARY KEY,first TEXT UNIQUE NOT NULL,payload BLOB NOT NULL);
 CREATE TABLE forms(key TEXT PRIMARY KEY,value TEXT NOT NULL,priority INTEGER NOT NULL DEFAULT 0,pos_mask TEXT) WITHOUT ROWID;
 CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID;`);
    const insert = db.prepare('INSERT INTO blocks(first,payload) VALUES(?,?)');
    for (let start = 0; start < rows.length; start += blockSize) {
      const block = rows.slice(start, start + blockSize),
        first = block[0]![0];
      const payload = gzipSync(JSON.stringify(block), { level: 9 });
      if (JSON.stringify(decodeBlock(first, payload)) !== JSON.stringify(block)) throw Error('Block round trip failed');
      insert.run(first, payload);
    }
    const alias = db.prepare('INSERT INTO forms(key,value,priority,pos_mask) VALUES(?,?,?,?)');
    for (const key of [...forms.keys()].sort(compareKeys)) {
      const rule = forms.get(key)!;
      let target = rule.target;
      const seen = new Set<string>([key]);
      // Flatten pure alias chains (where intermediate keys have no own entry),
      // while preserving direct links to valid lemmas (e.g. thoughts -> thought).
      while (!entries.has(target) && forms.has(target)) {
        if (seen.has(target) || seen.size >= 16) throw Error('Cyclic or overlong dictionary alias');
        seen.add(target);
        target = forms.get(target)!.target;
      }
      if (!key || !entries.has(target) || key === target) throw Error('Missing alias target');
      alias.run(key, target, rule.priority, rule.posMask);
    }
    const meta = db.prepare('INSERT INTO meta VALUES (?,?)');
    for (const [key, value] of Object.entries({
      direction,
      schemaVersion,
      datasetVersion,
      entries: String(entries.size),
    }))
      meta.run(key, value);
    db.exec('COMMIT');
  } finally {
    db.close();
  }
  return { filename, direction, entries: entries.size, forms: forms.size, empty, duplicates, ...fingerprint(path) };
}

export function buildSnapshot(
  directory: string,
  datasetVersion: string,
  input: Inputs,
  notice: string,
  sources?: readonly Record<string, unknown>[],
) {
  if (!notice.trim() || !datasetVersion.trim()) throw Error('Missing snapshot provenance');
  mkdirSync(directory);
  const files = (['en-vi', 'vi-en'] as const).map((d) => buildFile(directory, d, datasetVersion, input[d]));
  const path = join(directory, 'NOTICE.txt');
  writeFileSync(path, notice);
  const manifest = {
    schemaVersion,
    datasetVersion,
    blockSize,
    builtAt: new Date().toISOString(),
    node: process.version,
    sqlite: process.versions.sqlite,
    ...(sources ? { sources } : {}),
    inputSha256: createHash('sha256').update(JSON.stringify(input)).digest('hex'),
    notice: { filename: 'NOTICE.txt', ...fingerprint(path) },
    files,
  };
  writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  verifySnapshot(directory, datasetVersion);
  return manifest;
}
