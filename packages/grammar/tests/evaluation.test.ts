import assert from 'node:assert/strict';
import { test } from 'node:test';

import cases from '../evaluation/cases.json';
import passages from '../evaluation/passages.json';
import { concepts, normalize } from '../src/index.ts';
import development from './development.json';

test('the evaluation set covers ten positive and ten negative cases for each target', () => {
  assert.equal(cases.length, 240);
  assert.equal(concepts.length, 12);
  for (const id of concepts) {
    const rows = cases.filter((item) => item.target === id);
    assert.equal(rows.length, 20, id);
    assert.equal(rows.filter((item) => item.expected.some((note) => note.conceptId === id)).length, 10, id);
  }
  assert.equal(passages.length, 30);
  for (const domain of ['prose', 'subtitles', 'technical']) {
    assert.equal(passages.filter((item) => item.domain === domain).length, 10, domain);
  }
});

test('evaluation texts are distinct from development and labels use ordered UTF-16 ranges', () => {
  const canonical = (text: string) =>
    normalize(text)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const seen = new Set(development.map((item) => canonical(item.text)));
  const ids = new Set<string>();
  for (const { id, text, expected } of [...cases, ...passages]) {
    assert(!ids.has(id), id);
    ids.add(id);
    assert(!seen.has(canonical(text)), id);
    seen.add(canonical(text));
    assert.equal(text, normalize(text), id);
    const keys = new Set<string>();
    for (const note of expected) {
      assert(concepts.includes(note.conceptId), id);
      const key = JSON.stringify(note);
      assert(!keys.has(key), id);
      keys.add(key);
      assert(note.spans.length, id);
      let previous = 0;
      for (const { start, end } of note.spans) {
        assert(
          Number.isInteger(start) && Number.isInteger(end) && previous <= start && start < end && end <= text.length,
          id,
        );
        const span = text.slice(start, end);
        assert.equal(span, span.trim(), id);
        assert.doesNotMatch(span, /[\uD800-\uDFFF]/u, id);
        previous = end;
      }
    }
  }
});
