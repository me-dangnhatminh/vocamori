import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { mergeSkypediaSupplement } from '../scripts/skypedia-source.ts';
import type { Source } from '../scripts/build-dictionary.ts';

test('skypedia supplement adds new idioms and missing POS while preserving primary order and filtering noise', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vocamori-skypedia-test-'));
  const dbPath = join(dir, 'skypedia.db');
  try {
    const db = new DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE words (id INTEGER PRIMARY KEY, word TEXT NOT NULL, lang_code TEXT NOT NULL);
      CREATE TABLE definitions (id INTEGER PRIMARY KEY, definition TEXT NOT NULL, pos TEXT);
      CREATE TABLE word_definitions (id INTEGER PRIMARY KEY, word_id INTEGER, definition_id INTEGER);
      INSERT INTO words VALUES (1, 'give up', 'en'), (2, 'light', 'en'), (3, 'worked', 'en'), (4, 'peno-', 'en'), (5, 'wtf', 'en');
      INSERT INTO definitions VALUES
        (1, 'Từ bỏ một thói quen.', 'V'),
        (2, 'Ánh sáng phụ.', 'N'),
        (3, 'Châm lửa.', 'V'),
        (4, 'Đã làm việc.', 'V'),
        (5, 'Tiền tố nhiễu.', 'Z'),
        (6, '(cách dùng không được khuyên dùng của tham số |lang=)', 'X');
      INSERT INTO word_definitions VALUES (1,1,1), (2,2,2), (3,2,3), (4,3,4), (5,4,5), (6,5,6);
    `);
    db.close();

    const base: Source = {
      entries: [
        ['light', 'n', 'Ánh sáng chính'],
        ['work', 'v', 'Làm việc'],
      ],
      forms: { worked: 'work' },
    };
    const merged = mergeSkypediaSupplement(base, dbPath);
    assert.equal(merged.addedHeadwords, 1);
    assert.deepEqual(merged.source.entries, [
      ['light', 'n', 'Ánh sáng chính'],
      ['work', 'v', 'Làm việc'],
      ['give up', 'v', 'Từ bỏ một thói quen'],
      ['light', 'v', 'Châm lửa'],
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
