import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import development from './development.json';
import baseline from '../evaluation/cases.json';
import passages from '../evaluation/passages.json';
import { concepts, normalize } from '../src/index.ts';
import { validate } from '../scripts/score.ts';
import { blinded, check, report, type Item } from '../experiments/pattern/evaluation/report.ts';
import { reconcile } from '../experiments/pattern/evaluation/review.ts';

function jsonLines<T>(file: string): T[] {
  return readFileSync(new URL('../experiments/pattern/evaluation/' + file, import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

test('pattern comparison has disjoint challenges, balanced target labels and 60 source fingerprints', () => {
  const rows = jsonLines<Item>('cases.jsonl');
  validate(rows);
  const canonical = (text: string) =>
    normalize(text)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const seen = new Set([...development, ...baseline, ...passages].map((row) => canonical(row.text)));
  assert.equal(rows.length, 480);
  for (const { id, text, target, cluster } of rows) {
    assert.equal(cluster, target);
    assert.equal(text, normalize(text));
    assert(!seen.has(canonical(text)), id);
    seen.add(canonical(text));
  }
  for (const target of concepts) {
    const group = rows.filter((row) => row.target === target);
    assert.equal(group.length, 40, target);
    assert.equal(group.filter((r) => r.expected.some((n) => n.conceptId === target)).length, 20, target);
  }
  const reading = jsonLines<{ id: string; domain: string; cluster: string; digest: string }>('passages.jsonl');
  assert.equal(reading.length, 60);
  assert.equal(new Set([...rows, ...reading].map((r) => r.id)).size, 540);
  assert.equal(new Set(reading.map((r) => r.cluster)).size, 19);
  assert.equal(new Set(reading.map((r) => r.digest)).size, 60);
  for (const domain of ['prose', 'technical', 'subtitles'])
    assert.equal(reading.filter((r) => r.domain === domain).length, 20);
});

const note = { conceptId: 'existential', pattern: 'there + be', explanation: 'Có', spans: [{ start: 0, end: 8 }] };
const row = { id: 'one', text: 'There is a cat.', expected: [note], cluster: 'group' };
const prediction = { id: 'one', A: [], B: [note, note], C: [note] };
test('paired counts preserve one-to-one matching, missing predictions and undefined precision', () => {
  assert.throws(() => check([row], []));
  assert.throws(() => check([row], [{ ...prediction, id: 'other' }]));
  const { methods, sets, reviewed, reviewCount } = report([row], [prediction]);
  assert.deepEqual(methods, { A: 'pattern', B: 'pattern-pos', C: 'pattern-syntax' });
  assert.equal(reviewed, false);
  assert.equal(reviewCount, 1);
  const { results, paired } = sets.cases;
  assert.equal(results.A.precision, null);
  assert.equal(results.A.reversed, null);
  assert.equal(results.A.empty, 1);
  assert.equal(results.B.tp, 1);
  assert.equal(results.B.fp, 1);
  assert.equal(paired['C-B'].removed, 1);
  assert.equal(paired['C-A'].gained, 1);
  assert.equal(paired['C-A'].ci95.precision.valid, 0);
  assert.deepEqual(paired['C-A'].ci95.recall, { valid: 10000, low: 1, high: 1 });
});
test('blinding, adjudication and semantic vetoes retain false positives and missed references', () => {
  const [{ key, ...content }] = blinded([row], [prediction]);
  assert.deepEqual(content, { text: row.text, note });
  assert.equal(blinded([row], [{ ...prediction, C: [{ ...note, explanation: 'Khác' }] }]).length, 2);
  const one = { [key]: { verdict: 'ok' as const } };
  const two = { [key]: { verdict: 'reversed' as const, reason: 'inverted' } };
  assert.throws(() => reconcile([key], one, {}));
  assert.throws(() => reconcile([key], one, two));
  assert.throws(() => report([row], [prediction], { [key]: { verdict: 'wrong' } }));
  const decisions = reconcile([key], one, two, two);
  const result = report([row], [prediction], decisions).sets.cases.results.C;
  assert.deepEqual([result.tp, result.fp, result.fn, result.reversed], [0, 1, 1, 1]);
});
