import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { meaningGroup } from '@vocamori/shared';
import { fingerprint } from '../src/probe-storage.ts';
import { normalizeKey } from '../src/snapshot.ts';
import type { Source } from './build-dictionary.ts';
import { cleanGloss } from './raw-dictionary.ts';

export const skypediaSource = {
  file: 'skypedia-en-vi',
  language: 'en',
  commit: '68a5594836e6df8a3fab6eae5efda870ec8044f1',
  url: 'https://github.com/skypediacode/english-vietnamese-dictionary/raw/68a5594836e6df8a3fab6eae5efda870ec8044f1/dictionary_en_vi.db',
  sha256: '0166ecc317694b8cc210b634689b42302a7a4b11188c8810df31f5b5a90cd791',
  title: 'Skypedia English-Vietnamese Dictionary (derived from MinhQND, OVDP, Wiktionary, vntk, FVDP)',
  license: 'CC BY-SA 4.0',
} as const;

const excludedPos = new Set(['Z', 'prefix', 'name']);
const latinWord = /^[\p{Script=Latin}\p{M}][\p{Script=Latin}\p{M}'’–-]*(?: +[\p{Script=Latin}\p{M}'’–-]+)*$/u;
const templateNoise = /tham số \|lang=|\{\{|\}\}|^\s*[,;:]\s*\(như\)/iu;
const plainCrossRef = /^(?:xem|\(như\)|như)\s+[a-z][a-z'’ -]*\.?$/iu;

function mapSkypediaPos(raw: string | null, isPhrase: boolean): string | null {
  if (raw && excludedPos.has(raw)) return null;
  switch (raw) {
    case 'N':
    case 'noun':
    case 'n':
      return 'n';
    case 'V':
    case 'verb':
      return 'v';
    case 'A':
    case 'adj':
      return 'adj';
    case 'D':
    case 'adv':
      return 'adv';
    case 'E':
      return 'prep';
    case 'C':
      return 'conj';
    case 'P':
    case 'pron':
      return 'pron';
    case 'O':
      return 'int';
    case 'idiom':
    case 'phrase':
    case 'S':
      return 'phr';
    case 'M':
      return meaningGroup('num');
    case 'X':
    case 'abbrev':
    case null:
      return isPhrase ? 'phr' : 'web';
    default:
      return meaningGroup(raw);
  }
}

/**
 * Merge CC BY-SA 4.0 English-Vietnamese entries from skypediacode/english-vietnamese-dictionary
 * as a secondary supplement after primary Wiktionary entries.
 * Never overrides existing primary sense ordering.
 */
export function mergeSkypediaSupplement(
  base: Source,
  dbPath: string,
  expectedSha256?: string,
): { source: Source; addedHeadwords: number; addedSenses: number } {
  if (expectedSha256) {
    const digest = fingerprint(dbPath);
    assert.equal(digest.sha256, expectedSha256, 'Unexpected skypedia database SHA-256');
  }
  const existingHeadwords = new Set<string>();
  const existingPos = new Map<string, Set<string>>();
  for (const [word, pos] of base.entries) {
    const key = normalizeKey(word);
    existingHeadwords.add(key);
    let set = existingPos.get(key);
    if (!set) existingPos.set(key, (set = new Set()));
    set.add(meaningGroup(pos));
  }
  const existingForms = new Set(Object.keys(base.forms ?? {}).map((k) => normalizeKey(k)));

  const extraEntries: Source['entries'] = [];
  const addedKeys = new Set<string>();
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const stmt = db.prepare(`
      SELECT w.word AS word, d.pos AS pos, d.definition AS definition
      FROM words w
      JOIN word_definitions wd ON wd.word_id = w.id
      JOIN definitions d ON d.id = wd.definition_id
      WHERE w.lang_code = 'en'
      ORDER BY w.id, wd.id
    `);
    for (const row of stmt.iterate()) {
      const rawWord = typeof row.word === 'string' ? row.word : '';
      const key = normalizeKey(rawWord);
      if (!key || key.length > 100 || !latinWord.test(key)) continue;
      // Never inject a surface entry that would conflict with an already-resolved inflection form.
      if (!existingHeadwords.has(key) && existingForms.has(key)) continue;
      const rawDef = typeof row.definition === 'string' ? row.definition : '';
      if (!rawDef || templateNoise.test(rawDef)) continue;
      const gloss = cleanGloss(rawDef);
      if (!gloss || gloss.length > 500 || !/\p{L}/u.test(gloss) || plainCrossRef.test(gloss)) continue;
      const group = mapSkypediaPos(typeof row.pos === 'string' ? row.pos : null, key.includes(' '));
      if (!group) continue;
      // Add all valid senses for brand-new headwords/idioms, or fill missing POS groups on existing headwords.
      const hadWord = existingHeadwords.has(key);
      if (hadWord && existingPos.get(key)?.has(group)) continue;
      extraEntries.push([key, group, gloss]);
      if (!hadWord) addedKeys.add(key);
    }
  } finally {
    db.close();
  }

  return {
    source: {
      entries: base.entries.concat(extraEntries),
      forms: base.forms,
    },
    addedHeadwords: addedKeys.size,
    addedSenses: extraEntries.length,
  };
}
