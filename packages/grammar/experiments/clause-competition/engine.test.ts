import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyze as clause } from '../clause/engine/index.ts';
import { prepare } from '../shared/passage.ts';
import { collect } from './engine/candidates.ts';
import { analyze } from './engine/index.ts';
import { render } from './engine/render.ts';
import { resolve } from './engine/resolve.ts';
import type { Reading, Rule } from './engine/types.ts';

const passage = (text: string) => prepare({ id: 'local', text });
const habit: Reading = {
  sense: 'habit',
  conceptId: 'used-to',
  support: ['predicate: main use with infinitive'],
  against: [],
};
const tool: Reading = { sense: 'tool', conceptId: null, support: ['auxiliary: passive be governs used'], against: [] };

test('L preserves every Clause field and an empty evidence source changes neither baseline nor competition', () => {
  const p = passage('There was a light. She has been running. It can be used to clean it. She used to read.');
  const baseline = clause(p).notes;
  const options = { evidenceFor: () => [], rules: { used: () => [tool] } };
  assert.deepEqual(analyze(p, 'L', options), { notes: baseline, choices: [] });
  assert.deepEqual(analyze(p, 'M', options).notes, baseline);
  assert.deepEqual(analyze(p, 'DM', options).notes, analyze(p, 'D', options).notes);
});

test('collects original triggers even for declined readings and overlapping families', () => {
  const p = passage('  🐛 She’s left but she’s back. As though the way we came had turned! Is she used to it?  ');
  const cues = collect(p);
  assert.deepEqual(
    cues.map(({ sentence, family, trigger }) => [sentence, family, p.text.slice(trigger.start, trigger.end)]),
    [
      [0, 'perfect', '’s'],
      [0, 'contrast', 'but'],
      [0, 'perfect', '’s'],
      [1, 'as', 'As'],
      [1, 'contrast', 'though'],
      [1, 'way', 'the'],
      [1, 'turn', 'turned'],
      [2, 'used', 'used'],
    ],
  );
  assert.deepEqual(cues[0].trigger, { start: 6, end: 8 });
  assert.notDeepEqual(cues[2].trigger, cues[0].trigger);
});

test('order and lexical hints cannot break a structural tie', () => {
  const cue = collect(passage('She used to read.'))[0];
  const suffix = { ...habit, support: ['suffix: -ed', 'lexicon: used'] };
  assert.equal(resolve(cue, [suffix]).selected, null);
  assert.equal(resolve(cue, [tool, habit]).selected, null);
  assert.equal(resolve(cue, [{ ...habit, against: tool.support }]).selected, null);
  const selected = resolve(cue, [suffix, tool]);
  assert.equal(selected.selected, 'tool');
  assert.deepEqual(selected, resolve(cue, [tool, suffix]));
});

test('abstaining at an inverted be removes only that familiarity note and keeps nested and repeated notes', () => {
  const p = passage('Is she used to walking? She has been used to running. It can be used to clean it.');
  const before = clause(p).notes;
  assert.deepEqual(
    before.map((n) => n.conceptId),
    ['be-used-to', 'present-perfect', 'be-used-to', 'modal-passive'],
  );
  const used: Rule = (_, cue) => (cue.sentence === 0 ? [habit, tool] : cue.sentence === 2 ? [tool] : []);
  const run = analyze(p, 'D', { rules: { used } });
  assert.deepEqual(run.notes, before.slice(1));
  assert.deepEqual(
    run.choices.map((c) => c.selected),
    [null, 'tool'],
  );
  assert.ok(run.choices.every((c) => c.reason && !c.spanError));
});

test('an injected reading can introduce a missing note and change only one of two perfect readings', () => {
  const p = passage('I used to calibrate instruments. She has been running, but her sport has been fencing.');
  const used: Rule = (_, { i }) => [{ ...habit, form: { start: i, end: i + 2 } }];
  const perfect: Rule = (_, { i }) =>
    i < 6
      ? []
      : [
          {
            sense: 'state',
            conceptId: 'present-perfect',
            support: ['complement: nominal predicate'],
            against: [],
            form: { start: i, end: i + 1 },
          },
        ];
  const run = analyze(p, 'D', { rules: { used, perfect } });
  assert.deepEqual(
    run.notes.map((n) => n.conceptId),
    ['used-to', 'present-perfect-continuous', 'contrast', 'present-perfect'],
  );
  assert.match(run.notes[0].explanation, /“used to calibrate”.*thói quen/);
  assert.match(run.notes.at(-1)!.explanation, /“has been” ở thì hiện tại hoàn thành\./);
});

test('choice, safe span and Vietnamese focus are independent stages', () => {
  const p = passage('Has she been running?');
  const cue = collect(p)[0];
  const reading: Reading = {
    sense: 'activity',
    conceptId: 'present-perfect-continuous',
    support: ['complement: verbal predicate after been'],
    against: [],
    form: { start: 0, resume: 2, end: 3, question: true },
  };
  const choice = resolve(cue, [reading]);
  const note = render(p, choice)!;
  assert.match(note.explanation, /“Has … been running”.*hỏi/);
  const statement = render(p, resolve(cue, [{ ...reading, form: { ...reading.form!, question: false } }]))!;
  assert.deepEqual(statement.spans, note.spans);
  assert.doesNotMatch(statement.explanation, /hỏi/);
  for (const form of [
    { start: 0, end: 100 },
    { start: 2, end: 3 },
    { start: 0, end: 3, resume: 0 },
  ]) {
    const result = analyze(p, 'D', { rules: { perfect: () => [{ ...reading, form }] } });
    assert.equal(result.choices[0].selected, choice.selected);
    assert.ok(result.choices[0].spanError);
    assert.deepEqual(result.notes, []);
  }
});

test('render refuses incomplete predicates and stale cue offsets', () => {
  const p = passage('She used to read.');
  const cue = collect(p)[0];
  const choice = resolve(cue, [{ ...habit, form: { start: 1, end: 3 } }]);
  assert.ok(render(p, choice));
  assert.equal(render(p, resolve(cue, [{ ...habit, form: { start: 1, end: 2 } }])), null);
  assert.equal(render(passage('They used to read.'), choice), null);
});

test('repeated reading names cannot make the winning form depend on order', () => {
  const p = passage('She used to read.');
  const a = { ...habit, form: { start: 1, end: 3 } },
    b = { ...habit, support: ['lexicon: used'] };
  for (const readings of [
    [a, b],
    [b, a],
  ]) {
    const r = analyze(p, 'D', { rules: { used: () => readings } });
    assert.equal(r.choices[0].selected, null);
    assert.deepEqual(r.notes, []);
  }
});
test('a split cannot hide the required construction and punctuation cannot complete it', () => {
  for (const [text, form] of [
    ['She used to.', { start: 1, end: 3 }],
    ['She used to read.', { start: 1, end: 3, resume: 3 }],
  ] as const) {
    const p = passage(text);
    const r = analyze(p, 'D', { rules: { used: () => [{ ...habit, form }] } });
    assert.equal(render(p, r.choices[0]), null);
    assert.ok(r.choices[0].spanError);
  }
  const p = passage('She has been.');
  const r = analyze(p, 'D', {
    rules: { perfect: () => [{ ...habit, conceptId: 'present-perfect-continuous', form: { start: 1, end: 2 } }] },
  });
  assert.deepEqual(r.notes, []);
  assert.ok(r.choices[0].spanError);
});

test('a perfect highlight cannot include the subject of a contraction', () => {
  const p = passage('She’s left.');
  const choice = resolve(collect(p)[0], [{ ...habit, conceptId: 'present-perfect', form: { start: 0, end: 2 } }]);
  assert.equal(render(p, choice), null);
});
