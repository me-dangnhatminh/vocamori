import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import { types } from 'node:util';
import { deriveLemmaCandidates, dictionaryParts, type DictionarySense, type MeaningKey } from '@vocamori/shared';
import { fingerprint } from './probe-storage.ts';

export type Direction = 'en-vi' | 'vi-en';
export const schemaVersion = '4';
export const blockSize = 256;
export const normalizeKey = (word: string) =>
  word.trim().normalize('NFC').replace(/\s+/gu, ' ').toLowerCase().normalize('NFC');
export type Row = [string, [MeaningKey, string][]];
export const compareKeys = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));

// Algorithmic Vietnamese medial tone placement (old <-> new style) and i/y syllable toggle.
const viTonePairs: readonly [string, string][] = [
  ['oà', 'òa'],
  ['oá', 'óa'],
  ['oả', 'ỏa'],
  ['oã', 'õa'],
  ['oạ', 'ọa'],
  ['oè', 'òe'],
  ['oé', 'óe'],
  ['oẻ', 'ỏe'],
  ['oẽ', 'õe'],
  ['oẹ', 'ọe'],
  ['uỳ', 'ùy'],
  ['uý', 'úy'],
  ['uỷ', 'ủy'],
  ['uỹ', 'ũy'],
  ['uỵ', 'ụy'],
];
const viIYMap = new Map<string, string>([
  ['i', 'y'],
  ['í', 'ý'],
  ['ì', 'ỳ'],
  ['ỉ', 'ỷ'],
  ['ĩ', 'ỹ'],
  ['ị', 'ỵ'],
  ['y', 'i'],
  ['ý', 'í'],
  ['ỳ', 'ì'],
  ['ỷ', 'ỉ'],
  ['ỹ', 'ĩ'],
  ['ỵ', 'ị'],
]);
const viIYSyllable = /\b(qu|[klmt])([iíìỉĩịyýỳỷỹỵ])(?=\b)/gu;

function viOrthographyCandidates(key: string): string[] {
  const out = new Set<string>();
  let toNew = key;
  let toOld = key;
  for (const [oldTone, newTone] of viTonePairs) {
    toNew = toNew.replaceAll(oldTone, newTone);
    toOld = toOld.replaceAll(newTone, oldTone);
  }
  if (toNew !== key) out.add(toNew);
  if (toOld !== key) out.add(toOld);
  const baseForms = [key, ...out];
  for (const form of baseForms) {
    const toggled = form.replace(
      viIYSyllable,
      (_, onset: string, vowel: string) => onset + (viIYMap.get(vowel) ?? vowel),
    );
    if (toggled !== form) out.add(toggled);
  }
  return [...out];
}

export function decodeBlock(first: unknown, payload: unknown): Row[] {
  if (!types.isUint8Array(payload)) throw Error('Invalid payload');
  const rows = JSON.parse(gunzipSync(payload, { maxOutputLength: 4 * 1024 * 1024 }).toString('utf8'));
  if (!Array.isArray(rows) || !rows.length || rows.length > blockSize || rows[0]?.[0] !== first)
    throw Error('Invalid block');
  let previous = '';
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2) throw Error('Invalid dictionary row');
    const [key, values] = row;
    if (
      typeof key !== 'string' ||
      key !== normalizeKey(key) ||
      compareKeys(previous, key) >= 0 ||
      !Array.isArray(values) ||
      !values.length
    )
      throw Error('Invalid key');
    for (const value of values) {
      if (!Array.isArray(value) || value.length !== 2) throw Error('Invalid sense row');
      const [group, text] = value;
      if (
        typeof group !== 'string' ||
        !Object.hasOwn(dictionaryParts, group) ||
        typeof text !== 'string' ||
        !text.trim()
      )
        throw Error('Invalid sense');
    }
    previous = key;
  }
  return rows;
}

type FormRow = { value: string; priority: number; pos_mask: string | null };

function openDirection(dir: string, version: string, direction: Direction, verify: boolean) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const filename = direction === 'en-vi' ? 'en-vi.db' : 'vi-en.db';
  const file = manifest.files.find((f: { filename: string }) => f.filename === filename);
  if (
    manifest.datasetVersion !== version ||
    manifest.schemaVersion !== schemaVersion ||
    manifest.blockSize !== blockSize ||
    manifest.files.length !== 2 ||
    file?.direction !== direction
  )
    throw Error('Invalid manifest');
  const path = join(dir, filename);
  const digest = fingerprint(path);
  if (digest.bytes !== file.bytes || digest.sha256 !== file.sha256) throw Error('Invalid digest');
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const meta = db.prepare('SELECT value FROM meta WHERE key=?');
    for (const [key, value] of Object.entries({
      direction,
      datasetVersion: version,
      schemaVersion,
      entries: String(file.entries),
    })) {
      if (meta.get(key)?.value !== value) throw Error('Mismatched metadata');
    }
    if (verify) {
      if (
        db.prepare('PRAGMA journal_mode').get()?.journal_mode !== 'delete' ||
        db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
        db.prepare('PRAGMA foreign_key_check').get()
      )
        throw Error('Integrity check failed');
      let last = '',
        count = 0;
      const all = new Set<string>();
      for (const row of db.prepare('SELECT first,payload FROM blocks ORDER BY first').iterate()) {
        for (const [key] of decodeBlock(row.first, row.payload)) {
          if (compareKeys(last, key) >= 0) throw Error('Block overlap');
          all.add(key);
          last = key;
          count++;
        }
      }
      if (!count || count !== file.entries) throw Error('Wrong entry count');
      if (db.prepare('SELECT count(*) AS n FROM forms').get()?.n !== file.forms) throw Error('Wrong form count');
      for (const row of db.prepare('SELECT key,value,priority,pos_mask FROM forms').iterate()) {
        if (
          typeof row.key !== 'string' ||
          !row.key ||
          row.key !== normalizeKey(row.key) ||
          typeof row.value !== 'string' ||
          !all.has(row.value) ||
          row.key === row.value ||
          (row.priority !== 0 && row.priority !== 1) ||
          (row.pos_mask !== null &&
            (typeof row.pos_mask !== 'string' ||
              !row.pos_mask.length ||
              !row.pos_mask.split(',').every((p) => Object.hasOwn(dictionaryParts, p))))
        )
          throw Error('Broken form');
      }
    }
    const select = db.prepare('SELECT first,payload FROM blocks WHERE first <= ? ORDER BY first DESC LIMIT 1');
    const form = db.prepare('SELECT value,priority,pos_mask FROM forms WHERE key=?');
    const blocks = new Map<string, Map<string, Row[1]>>();
    function exact(key: string): DictionarySense[] {
      const row = select.get(key);
      if (!row) return [];
      if (typeof row.first !== 'string') throw Error('Invalid block');
      let cached = blocks.get(row.first);
      if (!cached) {
        cached = new Map(decodeBlock(row.first, row.payload));
        if (blocks.size >= 16) blocks.delete(blocks.keys().next().value!);
      }
      blocks.delete(row.first);
      blocks.set(row.first, cached);
      return (cached.get(key) ?? []).map(([group, text]) => ({ lemma: key, group, text, sources: ['sqlite'] }));
    }
    function applyForm(senses: DictionarySense[], row: FormRow): DictionarySense[] {
      let related = exact(row.value);
      if (row.pos_mask) {
        const allowed = new Set(row.pos_mask.split(','));
        related = related.filter((s) => allowed.has(s.group));
      }
      return row.priority === 1 ? [...senses, ...related] : [...related, ...senses];
    }
    return {
      close: () => db.close(),
      exact,
      lookup(word: string) {
        const original = normalizeKey(word);
        let key = original;
        let senses = exact(key);
        let link = form.get(key) as FormRow | undefined;
        if (direction === 'en-vi' && !senses.length && !link && original.includes('’')) {
          key = original.replaceAll('’', "'");
          senses = exact(key);
          link = form.get(key) as FormRow | undefined;
        }
        if (link) return applyForm(senses, link);
        if (direction === 'en-vi' && !key.includes(' ')) {
          for (const candidate of deriveLemmaCandidates(key)) {
            if (candidate === key || candidate.length < 2) continue;
            const hits = exact(candidate);
            const candidateLink = form.get(candidate) as FormRow | undefined;
            if (hits.length) return [...senses, ...hits];
            if (candidateLink) {
              const aliased = applyForm([], candidateLink);
              if (aliased.length) return [...senses, ...aliased];
            }
          }
        }
        if (direction === 'vi-en' && !senses.length) {
          for (const candidate of viOrthographyCandidates(key)) {
            const hits = exact(candidate);
            if (hits.length) return hits;
            const candidateLink = form.get(candidate) as FormRow | undefined;
            if (candidateLink) {
              const aliased = applyForm([], candidateLink);
              if (aliased.length) return aliased;
            }
          }
        }
        return senses;
      },
    };
  } catch (err) {
    db.close();
    throw err;
  }
}

export function verifySnapshot(dir: string, version: string) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const notice = fingerprint(join(dir, 'NOTICE.txt'));
  if (
    readdirSync(dir).length !== 4 ||
    notice.sha256 !== manifest.notice.sha256 ||
    notice.bytes !== manifest.notice.bytes
  )
    throw Error('Invalid package');
  for (const direction of ['en-vi', 'vi-en'] as const) openDirection(dir, version, direction, true).close();
}

export function createReader(dir: string, version: string) {
  const opened = new Map<Direction, ReturnType<typeof openDirection>>();
  return {
    lookup(direction: Direction, word: string) {
      let handle = opened.get(direction);
      if (!handle) {
        handle = openDirection(dir, version, direction, false);
        opened.set(direction, handle);
      }
      return handle.lookup(word);
    },
    close() {
      for (const h of opened.values()) h.close();
      opened.clear();
    },
  };
}
