import test from 'node:test';
import assert from 'node:assert/strict';
import rows from './development.json';
import { analyzeGrammar, concepts, createAnalyzer, normalize } from '../src/index.ts';
import { data } from '../src/data.ts';
import { score, compareCore, validate } from '../scripts/score.ts';

test('all development labels are matched exactly, including the 36 initial probes', () => {
  validate(rows);
  assert.equal(rows.filter(({ id }) => id.startsWith('probe-')).length, 36);
  assert.equal(concepts.length, 12);
  for (const id of concepts) {
    const cases = rows.filter((row) => row.target === id);
    assert.ok(cases.length >= 10, id);
    assert.ok(
      cases.some((row) => row.expected.some((label) => label.conceptId === id)),
      id,
    );
    assert.ok(
      cases.some((row) => row.expected.every((label) => label.conceptId !== id)),
      id,
    );
  }
  for (const { id, text, expected } of rows) {
    const actual = analyzeGrammar(text);
    assert.deepEqual(
      actual.map(({ conceptId, spans }) => ({ conceptId, spans })),
      expected,
      id,
    );
    for (const { pattern, explanation } of actual) {
      assert.ok(pattern && explanation && !explanation.includes('{'), id);
    }
  }
});

test('UTF-16 offsets target normalized text and preserve repeated, contracted, and interrupted phrases', () => {
  const raw = '   🍁 cafe\u0301.\nHas she eaten yet?\nI’ve gone. I’ve gone.  ';
  const text = normalize(raw);
  assert.equal(text, '🍁 café.\nHas she eaten yet?\nI’ve gone. I’ve gone.');
  const notes = analyzeGrammar(raw);
  assert.deepEqual(
    notes.map((note) => note.spans.map(({ start, end }) => text.slice(start, end))),
    [['Has', 'eaten'], ['’ve gone'], ['’ve gone']],
  );
  assert.match(notes[0].explanation, /đã ăn hay chưa/);
  assert.equal(notes[1].spans[0].start, text.indexOf('’'));
  assert.equal(notes[2].spans[0].start, text.lastIndexOf('’'));
  assert.deepEqual(analyzeGrammar('   '), []);
  assert.deepEqual(analyzeGrammar('!'.repeat(2000)), []);
  assert.throws(() => analyzeGrammar('!'.repeat(2001)), RangeError);
});

test('bad manifests, lexical data, rule references and translations fail before analysis', () => {
  const corruptions: ((copy: typeof data) => void)[] = [
    (copy) => copy.manifest.format++,
    (copy) => copy.rules.push(copy.rules[0]),
    (copy) => copy.rules.pop(),
    (copy) => (copy.rules[0].conceptId = 'invalid'),
    (copy) => (copy.rules[0].triggers = '['),
    (copy) => (copy.rules[0].pattern = ''),
    (copy) => (copy.lexicon.participle = ''),
    (copy) => copy.notes.push(copy.notes[0]),
    (copy) => copy.notes.pop(),
    (copy) => (copy.notes[0].explanation = 'oops'),
    (copy) => (copy.perfect.action = '{phrase}'),
  ];
  for (const corrupt of corruptions) {
    const copy = structuredClone(data);
    corrupt(copy);
    assert.throws(() => createAnalyzer(copy));
  }
});
test('an independent Vietnamese revision can be loaded and rolled back', () => {
  const input = 'There is a problem.';
  const original = analyzeGrammar(input);
  const updated = structuredClone(data);
  updated.manifest.version = '0.1.1';
  updated.notes.find((note) => note.conceptId === 'existential')!.explanation = '“{phrase}” giới thiệu sự tồn tại.';
  assert.equal(createAnalyzer(updated)(input)[0].explanation, '“There is” giới thiệu sự tồn tại.');
  assert.deepEqual(createAnalyzer(data)(input), original);
});
test('scoring is one-to-one, counts wrong meanings and wrong spans as FP + FN and excludes fallback core notes', () => {
  const input = rows.slice(0, 1);
  const [note] = analyzeGrammar(input[0].text);
  assert.deepEqual(score(input, [], () => [note, note]).total, { tp: 1, fp: 1, fn: 0, precision: 0.5, recall: 1 });
  const wrong = { tp: 0, fp: 1, fn: 1, precision: 0, recall: 0 };
  assert.deepEqual(score(input, [{ id: input[0].id, index: 0, reason: 'wrong meaning' }]).total, wrong);
  assert.deepEqual(score(input, [], () => [{ ...note, spans: [{ start: 1, end: 2 }] }]).total, wrong);
  assert.equal(score(input, [], () => []).total.precision, null);
  assert.throws(() => score(input, [{ id: 'missing', index: 0, reason: 'wrong meaning' }]));
  assert.throws(() => validate([...input, ...input]));
  assert.throws(() =>
    validate([{ ...input[0], expected: [{ conceptId: 'existential', spans: [{ start: 0, end: 10000 }] }] }]),
  );
  const probes = rows.filter(({ id }) => id.startsWith('probe-'));
  assert.deepEqual(
    compareCore(probes).map(({ group, core: { tp, fp, fn } }) => [group, tp, fp, fn]),
    [
      ['existential', 2, 1, 1],
      ['perfect', 2, 4, 4],
      ['contrast', 2, 2, 0],
      ['manner', 1, 2, 1],
    ],
  );
});
