import assert from 'node:assert/strict';
import test from 'node:test';
import { normalize } from '../../src/index.ts';
import { align, startModel } from './model.ts';
import { prepare, validateInput } from '../shared/passage.ts';
import { compare, infer } from './infer.ts';
import { regression } from './regression.ts';
import { detect } from './signals.ts';

test('labels, duplicate IDs, oversized passages and invalid offsets are rejected', () => {
  const input = { id: 'a', text: '🌱'.repeat(1000) };
  assert.equal(prepare(input).text.length, 2000);
  assert.throws(() => prepare({ ...input, text: input.text + '!' }), RangeError);
  assert.throws(() => validateInput([input, input]));
  assert.throws(() => validateInput([{ ...input, expected: [] }]));
  const sample = prepare({ id: 'u', text: '🌱' });
  const tag = { text: '🌱', start: 0, end: 2, pos: 'X', tag: 'SYM' };
  assert.deepEqual(align(sample.text, sample.tokens[0], [{ ...tag, end: 1 }], false), { error: 'alignment' });
  assert.deepEqual(align(sample.text, sample.tokens[0], [{ ...tag, text: 'ab' }], false), { error: 'alignment' });
  assert.deepEqual(align(sample.text, sample.tokens[0], [tag], true), { error: 'missing' });
  assert.deepEqual(align(sample.text, sample.tokens[0], [{ ...tag, head: 0, dep: 'ROOT' }], false), { error: 'model' });
});

test('one bad alignment only reverts its sentence and missing results and errors stay in the sample', () => {
  const passage = prepare({ id: 'e', text: 'We have heated floors. I have eaten. We have gone. We have slept.' });
  const tags = passage.tokens[0].map((_, j) => ({ tag: 'X', pos: ['PRON', 'VERB', 'ADJ', 'NOUN', 'PUNCT'][j] }));
  const { A, B, C, fallback } = compare(
    passage,
    [{ tags }, { error: 'alignment' }, { error: 'model' }],
    [{ tags, relations: tags.map(() => ({ dep: 'ROOT', head: 0 })) }, { error: 'missing' }, { error: 'model' }],
  );
  assert.equal(fallback, 'alignment,model,missing');
  assert.equal(A.length, 4);
  assert.deepEqual(B, A.slice(1));
  assert.deepEqual(C, B);
  const failed = compare(passage, [{ tags }], [{ tags: [], relations: [] }]);
  assert.equal(failed.fallback, 'pos-mismatch,missing,missing,missing');
  assert.deepEqual(failed.A, failed.B);
  assert.deepEqual(failed.B, failed.C);
});

test('a timeout closes the worker and returns a distinct error', async () => {
  const model = startModel('B', 1);
  try {
    const result = await model.annotate(prepare({ id: 'a', text: 'Hello.' }));
    assert.deepEqual(result, [{ error: 'timeout' }]);
  } finally {
    model.close();
  }
});

test('C only removes the continuous reading when a complement is attached to been', () => {
  const {
    text,
    tokens: [ts],
  } = prepare({ id: 'x', text: 'His role has been helping clients.' });
  const tags = ts.map((_, j) => ({ tag: j === 4 ? 'VBG' : 'X', pos: 'X' }));
  const relations = ts.map((_, j) => ({ head: 3, dep: j === 4 ? 'xcomp' : 'ROOT' }));
  const label = () => detect(text, ts, tags, relations).map((n) => n.conceptId);
  assert.deepEqual(label(), ['present-perfect']);
  relations[3].dep = 'aux';
  relations[4].dep = 'ROOT';
  assert.deepEqual(label(), ['present-perfect-continuous']);
});

const live = { skip: !process.env.GRAMMAR_PYTHON, timeout: 60000 };
test(
  'real B and C agree on tokens and POS across the pattern baseline and disabling each signal restores all notes',
  live,
  async () => {
    const runs = await regression();
    assert.deepEqual(
      runs.map((r) => r.fallbacks),
      [[], [], []],
    );
    assert.deepEqual(
      runs.map((r) => r.totals.map(({ tp, fp, fn }) => [tp, fp, fn])),
      [
        [
          [80, 0, 0],
          [80, 0, 0],
          [80, 0, 0],
        ],
        [
          [115, 10, 16],
          [129, 8, 2],
          [130, 4, 1],
        ],
        [
          [38, 0, 8],
          [42, 0, 4],
          [44, 0, 2],
        ],
      ],
    );
    for (const run of runs)
      assert.deepEqual(
        run.changes.filter((c) => c.fp || c.fn),
        [],
      );
  },
);

test('real signals distinguish paired constructions, contracted forms and disjoint spans', live, async () => {
  const pairs: [string, string[], string[]?][] = [
    ['   🍁 cafe\u0301.\nHas she eaten yet?\nI’ve gone. I’ve gone.  ', ['Has … eaten', '’ve gone', '’ve gone']],
    ['They have woven a hat. They have a woven hat.', ['have woven']],
    ['We have heated the room. We have heated floors.', ['have heated']],
    ['The story turned tragic. Please turn left.', ['turned tragic']],
    ['Near the coast there is very little shade. Getting there is half the fun.', ['there is']],
    ['The child was too sleepy to concentrate. I was too close to the door.', ['too sleepy to concentrate']],
    ['They are quite used to it. A lens is used to examine the leaves.', ['are quite used to it']],
    [
      'The crew have been building a boat. The flats have been buildings for ages.',
      ['have been building', 'have been'],
    ],
    ['I moved closer to hear her better. I tried to hear her better.', ['to hear her']],
    [
      'What did the shop use to sell? What tool did you use to remove it?',
      ['use to sell', 'use to remove'],
      ['use to sell'],
    ],
    [
      'The guard used the whistle to signal the team. The guard used to signal the team.',
      ['used to signal'],
      ['to signal the team', 'used to signal'],
    ],
    [
      'Have the children in the red car ever visited? Can the children in the red car be rescued?',
      [],
      ['Have … ever visited', 'Can … be rescued'],
    ],
    [
      'The hedges turned green almost overnight, yet the pear tree remained bare. Has it arrived yet?',
      ['turned green', 'yet', 'Has … arrived'],
    ],
    [
      'He left to repair the roof himself. He left to repair it himself.',
      ['to repair the roof himself', 'to repair it'],
      ['to repair the roof', 'to repair it'],
    ],
  ];
  const results = await infer(
    pairs.map(([text], i) => ({ id: String(i), text })),
    true,
  );
  for (const [i, [raw, B, C = B]] of pairs.entries()) {
    const text = normalize(raw);
    const row = results[i];
    assert.equal(row.fallback, undefined);
    for (const key of ['B', 'C'] as const)
      assert.deepEqual(
        row[key].map((n) => n.spans.map((s) => text.slice(s.start, s.end)).join(' … ')),
        key === 'B' ? B : C,
        text,
      );
  }
});
