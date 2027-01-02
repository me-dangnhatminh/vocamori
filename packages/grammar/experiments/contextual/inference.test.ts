import assert from 'node:assert/strict';
import test from 'node:test';
import { concepts } from '../../src/index.ts';
import { prepare } from '../shared/passage.ts';
import { analyze, type Stage } from './engine/index.ts';
import { infer, type TraceRow } from './infer.ts';

const passage = (text: string, id = 'test') => prepare({ id, text });
const inspect = (text: string, stage: Stage = 'explain') => analyze(passage(text), undefined, { stage, trace: true });
const notes = (text: string) => inspect(text).notes;
const phrases = (text: string) => {
  const p = passage(text);
  return analyze(p).notes.map((n) => n.spans.map((s) => p.text.slice(s.start, s.end)).join(' … '));
};

const contrasts: [string, string, string, string, string][] = [
  [
    'existential',
    'There was a leak.',
    'Are there any tickets?',
    'The cats over there are asleep.',
    'Getting there is easy.',
  ],
  [
    'present-perfect',
    'She has tiled the roof.',
    'We have painted the walls.',
    'They have tiled roofs.',
    'We have painted doors.',
  ],
  [
    'present-perfect-continuous',
    'They have been playing.',
    'Has she been studying?',
    'They cannot have been playing.',
    'She can’t have been studying.',
  ],
  [
    'as-time',
    'As the train arrived, everyone rose.',
    'As the activity begins everyone starts dancing.',
    'As a cook, I get up early.',
    'As you know, we moved.',
  ],
  ['turn-change', 'The sky turned grey.', 'His face turns pale.', 'He turned left.', 'We turned off the lights.'],
  [
    'purpose',
    'I walked to buy milk.',
    'She stopped to get water.',
    'I walked him through how to buy milk.',
    'She tried to get water.',
  ],
  ['contrast', 'Although it rained, we ran.', 'He left, but she stayed.', 'They are not home yet.', 'Wait a while.'],
  [
    'manner',
    'I like the way she speaks.',
    'Do it the way that I did.',
    'He walked all the way home.',
    'Show me the way to town.',
  ],
  [
    'used-to',
    'I used to swim.',
    'We didn’t use to run.',
    'What tool did you use to fix it?',
    'The cloth used to cover the bowls was red.',
  ],
  [
    'be-used-to',
    'She is used to swimming.',
    'He was used to it.',
    'A blade is used to cut.',
    'This device was used to measure pressure.',
  ],
  [
    'modal-passive',
    'The desk would be painted.',
    'Can the report be sent?',
    'I would be delighted.',
    'We could be asleep.',
  ],
  [
    'too-to',
    'She was too busy to help.',
    'He was not too tired to run.',
    'She was only too glad to help.',
    'He was all too happy to assist.',
  ],
];
test('all concepts have lexical preservation and opposite readings in R', () => {
  assert.deepEqual(contrasts.map((c) => c[0]).sort(), [...concepts].sort());
  for (const [id, ...rows] of contrasts)
    for (const [j, text] of rows.entries()) {
      const result = inspect(text);
      assert.equal(
        result.notes.some((n) => n.conceptId === id),
        j < 2,
        text,
      );
      assert.deepEqual(analyze(passage(text, 'other'), undefined, { trace: true }), result);
      assert.deepEqual(analyze(passage(text)).notes, result.notes);
      for (const t of result.traces) {
        assert.ok(t.decision && t.reason && t.alternatives.length > 1 && t.evidence.length >= 2, text);
        if (!t.sense) {
          assert.deepEqual(t.spans, []);
          assert.equal(t.template, null);
          continue;
        }
        assert.ok(t.template && t.explanation && t.variables.phrase && t.boundary, text);
        assert.ok(t.alternatives.includes(t.sense));
        assert.doesNotMatch(t.explanation, /undefined|\{\w+\}/);
        assert.ok(result.notes.some((n) => n.conceptId === t.conceptId && n.explanation === t.explanation));
      }
    }
});

test('focus and external negation survive inversion and span reconstruction', () => {
  assert.match(notes('How far have the runners travelled?')[0].explanation, /bao xa/);
  assert.doesNotMatch(notes('How far have the runners travelled?')[0].explanation, /hay chưa/);
  assert.match(notes('Have the runners travelled?')[0].explanation, /hay chưa/);
  assert.match(notes('How long have they been dancing?')[0].explanation, /bao lâu/);
  assert.match(notes('How many books have you read?')[0].explanation, /số lượng/);
  assert.match(notes('Have you never eaten fish?')[0].explanation, /phủ định/);
  assert.match(notes('He did not use to swim.')[0].explanation, /trước đây không/);
  assert.match(notes('She isn’t used to driving.')[0].explanation, /không quen/);
  assert.match(notes('I am not too busy to help.')[0].explanation, /chưa đến nỗi/);
  assert.match(notes('I am too busy to help.')[0].explanation, /vượt quá/);
  for (const modal of ['cannot', 'can’t', 'can not', 'could never'])
    assert.deepEqual(notes('We ' + modal + ' have been reading.'), []);
});

test('UTF-16 ranges include particles and lists, exclude inverted subjects, preserve repeated occurrences', () => {
  assert.deepEqual(phrases('  🍁 Cafe\u0301. How far have the runners travelled? I’ve left. I’ve left.  '), [
    'have … travelled',
    '’ve left',
    '’ve left',
  ]);
  assert.deepEqual(phrases('They built a fence to keep the goats out.'), ['to keep the goats out']);
  assert.deepEqual(phrases('We went to buy rice, fruit and milk before dawn.'), ['to buy rice, fruit and milk']);
  assert.deepEqual(phrases('I opened the window to let some air in.'), ['to let some air in']);
  for (const comma of [',', ''])
    assert.deepEqual(phrases('As the train arrived' + comma + ' everyone rose.'), ['As the train arrived']);
  assert.deepEqual(phrases('Can the children in the red car be rescued?'), ['Can … be rescued']);
  assert.deepEqual(notes('🍁 Nothing here.'), []);
  assert.throws(() => passage('🍁'.repeat(1001)), RangeError);
});

test('ablation preserves selection, final rendering preserves spans', () => {
  const text = 'How far have the runners travelled?';
  const a = inspect(text, 'sense'),
    b = inspect(text, 'span'),
    c = inspect(text);
  assert.deepEqual(
    a.traces.map((t) => t.sense),
    b.traces.map((t) => t.sense),
  );
  assert.notDeepEqual(a.notes[0].spans, b.notes[0].spans);
  assert.deepEqual(b.notes[0].spans, c.notes[0].spans);
  assert.notEqual(b.notes[0].explanation, c.notes[0].explanation);
});

test('an unfamiliar verb still generates a candidate and individual failures leave other sentences intact', () => {
  const p = passage('I walked to forage. We have left. They have gone. I have eaten. We have arrived.');
  const tags = p.tokens[0].map((_, j) => ({ tag: j === 3 ? 'VB' : 'X', pos: j === 3 ? 'VERB' : 'X' }));
  const relations = tags.map((_, j) => ({ head: 1, dep: j === 3 ? 'advcl' : 'ROOT' }));
  const annotations = [
    { tags, relations },
    { error: 'timeout' as const },
    { tags: [], relations: [] },
    { error: 'model' as const },
  ];
  const R = analyze(p, undefined, { trace: true });
  assert.ok(R.traces.some((t) => t.conceptId === 'purpose' && t.sense === null));
  const S = analyze(p, annotations, { trace: true });
  assert.equal(S.fallback, 'timeout,alignment,model,missing');
  assert.equal(S.notes[0].conceptId, 'purpose');
  assert.ok(S.traces[0].evidence.some((e) => e.source === 'spaCy'));
  assert.deepEqual(S.notes.slice(1), R.notes);
  assert.deepEqual(analyze(p, annotations, { trace: true, signals: false }), R);
});

test('the four-way adapter rejects answers and duplicate IDs before spawning workers', async () => {
  const row = { id: 'only', text: 'Are there birds?' };
  await assert.rejects(infer([row, row]));
  await assert.rejects(infer([Object.assign({ expected: [] }, row)]));
});

test(
  'pinned model, all arms and both trace streams',
  { skip: !process.env.GRAMMAR_PYTHON, timeout: 60000 },
  async () => {
    const traces: TraceRow[] = [];
    const input = [
      'How far have the runners travelled?',
      'They cannot have been working.',
      'They have tiled roofs.',
      'I walked him through how to buy milk.',
      'They have tiled the roofs.',
      'She was only too glad to help.',
    ].map((text, i) => ({ id: String(i), text }));
    const predictions = await infer(input, traces);
    assert.equal(predictions.length, input.length);
    for (const [i, row] of predictions.entries()) {
      assert.equal(row.fallback, undefined);
      assert.equal(row.id, input[i].id);
      assert.equal(traces[i].id, row.id);
      for (const arm of ['R', 'S'] as const) {
        assert.equal(row[arm].length, [0, 4].includes(i) ? 1 : 0, input[i].text);
        assert.deepEqual(
          traces[i][arm].filter((t) => t.sense).map((t) => t.explanation),
          row[arm].map((n) => n.explanation),
        );
      }
    }
    assert.match(predictions[0].S[0].explanation, /bao xa/);
  },
);
