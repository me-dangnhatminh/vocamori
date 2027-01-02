import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Item } from '../clause/evaluation/protocol.ts';
import { auditLabels } from './corpus.ts';

const span = (start: number, end: number) => ({ start, end });
const item = (text: string, expected: Item['expected']): Item => ({ id: 'example', cluster: 'sample', text, expected });
const contrast = (start: number) => ({ conceptId: 'contrast', spans: [span(start, start + 3)] });

test('flags the substring in Contributing separately from absent legacy triggers', () => {
  const row = item('Contributing is hard but useful.', [contrast(6), contrast(21)]);
  const original = structuredClone(row);
  const issues = auditLabels([row]);
  assert.deepEqual(
    issues.filter((issue) => issue.reason !== 'missing-trigger'),
    [{ id: row.id, span: span(6, 9), reason: 'token-boundary' }],
  );
  assert.deepEqual(
    issues.filter((issue) => issue.reason === 'missing-trigger').map((issue) => issue.span),
    [span(6, 9), span(21, 24)],
  );
  assert.deepEqual(row, original);
});

test('keeps split UTF-16 highlights, contracted auxiliaries and repeated triggers distinct', () => {
  const text = "🌍 Has she left? She’s left. I've left. But why? But how?";
  const perfect = (start: number, end: number, spans = [span(start, end + 5)]) => ({
    conceptId: 'present-perfect',
    trigger: span(start, end),
    spans,
  });
  const row = item(text, [
    perfect(3, 6, [span(3, 6), span(11, 15)]),
    perfect(20, 22),
    perfect(30, 33),
    { ...contrast(40), trigger: span(40, 43) },
    { ...contrast(49), trigger: span(49, 52) },
  ]);
  assert.deepEqual(auditLabels([row]), []);
  row.expected[4].trigger = span(40, 43);
  assert.deepEqual(auditLabels([row]), [{ id: row.id, span: span(40, 43), reason: 'trigger-outside-highlight' }]);
});

test('checks the word present at the trigger and both edges of each span', () => {
  const text = 'She has gone.';
  const issues = (start: number, end: number, trigger = span(4, 7)) =>
    auditLabels([item(text, [{ conceptId: 'present-perfect', trigger, spans: [span(start, end)] }])]);
  assert.equal(issues(5, 12)[0].reason, 'token-boundary');
  assert.equal(issues(4, 11)[0].reason, 'token-boundary');
  assert.equal(issues(4, 12, span(4, 6))[0].reason, 'invalid-trigger');
  assert.equal(issues(4, 12, span(8, 12))[0].reason, 'invalid-trigger');
  assert.equal(
    auditLabels([item('and', [contrast(0)])]).some((i) => i.reason === 'unexpected-highlight'),
    true,
  );
});

test('rejects unordered, empty, fractional and out-of-bounds ranges', () => {
  const text = 'Has she left?';
  for (const spans of [[], [span(0, 3), span(0, 3)], [span(0, 0)], [span(0, 3.1)], [span(-1, 3)], [span(0, 14)]]) {
    const row = item(text, [{ conceptId: 'present-perfect', spans, trigger: span(0, 3) }]);
    assert.equal(auditLabels([row])[0].reason, 'invalid-span');
  }
});

test('checks the normalized input limit in UTF-16 even for rows without labels', () => {
  const text = '🌍'.repeat(1000);
  assert.deepEqual(auditLabels([item(text, [])]), []);
  for (const invalid of ['', ' hi', 'cafe\u0301', text + 'a'])
    assert.deepEqual(auditLabels([item(invalid, [])]), [
      { id: 'example', span: span(0, invalid.length), reason: 'invalid-text' },
    ]);
});

test('allows an auxiliary suffix on a noun only from its apostrophe', () => {
  const text = 'Our pilot’s left.';
  const label = { conceptId: 'present-perfect', spans: [span(9, 16)] };
  assert.deepEqual(auditLabels([item(text, [{ ...label, trigger: span(9, 11) }])]), []);
  assert.deepEqual(
    auditLabels([item(text, [label])]).map((i) => i.reason),
    ['missing-trigger'],
  );
  assert.equal(auditLabels([item(text, [{ ...label, spans: [span(10, 16)] }])])[0].reason, 'token-boundary');
});

test('rejects a subject inside a contracted auxiliary highlight with or without an annotated trigger', () => {
  for (const text of ['Our pilot’s left.', "Our pilot's left."]) {
    const label = { conceptId: 'present-perfect', spans: [span(4, 16)] };
    const issue = { id: 'example', span: span(4, 16), reason: 'unexpected-highlight' };
    assert.deepEqual(auditLabels([item(text, [{ ...label, trigger: span(9, 11) }])]), [issue]);
    assert.deepEqual(auditLabels([item(text, [label])]), [{ ...issue, reason: 'missing-trigger' }, issue]);
  }
});
