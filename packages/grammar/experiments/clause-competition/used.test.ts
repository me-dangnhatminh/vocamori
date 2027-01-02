import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepare } from '../shared/passage.ts';
import { analyze } from './engine/index.ts';
import probes from './used.probes.json';

for (const arm of ['D', 'DM'] as const) {
  function check(key: string, sense: string | null, concept?: string, spans: string[] = []) {
    const p = prepare(probes.find((row) => row.id === 'dev-used-' + key)!);
    const run = analyze(p, arm);
    const choices = run.choices.filter((x) => x.cue.family === 'used');
    assert.deepEqual(
      choices.map((x) => x.selected),
      [sense],
      p.text,
    );
    assert.ok(!choices[0].spanError);
    const notes = run.notes.filter((n) => n.conceptId.endsWith('used-to'));
    assert.deepEqual(
      notes.map((n) => n.conceptId),
      concept ? [concept] : [],
      p.text,
    );
    assert.deepEqual(
      notes.flatMap((n) => n.spans.map((s) => p.text.slice(s.start, s.end))),
      spans,
    );
    return run.notes;
  }

  test(arm + ' distinguishes habitual, reduced relative and passive readings with context', () => {
    check('fragment', null);
    check('habit', 'habit', 'used-to', ['used to lift']);
    check('relative', 'relative');
    check('passive', 'function');
    check('function', 'function');
    assert.deepEqual(
      check('modal', 'function').map((n) => n.conceptId),
      ['modal-passive'],
    );
  });

  test(arm + ' retains nominal or gerund complements of prepositional to across inversion', () => {
    check('she', 'familiarity', 'be-used-to', ['’s used to lifting']);
    check('they', 'familiarity', 'be-used-to', ["'re used to lifting"]);
    check('i', 'familiarity', 'be-used-to', ['’m used to lifting']);
    check('familiar', 'familiarity', 'be-used-to', ['is used to lifting']);
    const [question] = check('inverted', 'familiarity', 'be-used-to', ['Is', 'used to lifting']);
    assert.match(question.explanation, /hỏi/);
    check('noun', 'familiarity', 'be-used-to', ["isn't used to the heavy equipment"]);
  });

  test(arm + ' distinguishes do support from a fronted or explicit instrument', () => {
    const [negative] = check('negative', 'habit', 'used-to', ['use to lift']);
    assert.match(negative.explanation, /phủ định/);
    const [question] = check('question', 'habit', 'used-to', ['use to lift']);
    assert.match(question.explanation, /câu hỏi/);
    for (const key of ['fronted', 'object', 'tool']) check(key, 'instrument');
  });

  test(arm + ' suppresses the cross-family false habit in the existing p09-04b negative', () => {
    const p = prepare({ id: 'p09-04b', text: 'Are these ponies used to pull carts?' });
    const run = analyze(p, arm);
    assert.equal(run.choices.find((c) => c.cue.family === 'used')?.selected, 'function');
    assert.ok(!run.notes.some((n) => n.conceptId.endsWith('used-to')));
  });

  test(arm + ' keeps independent uses in the same sentence', () => {
    const run = analyze(prepare(probes.find((row) => row.id === 'dev-used-multiple')!), arm);
    assert.deepEqual(
      run.notes.map((n) => n.conceptId),
      ['used-to', 'be-used-to'],
    );
  });
}

test('only DM consumes supplied evidence, and a new base verb does not override passive inversion', () => {
  for (const [key, sense] of [
    ['morphology', 'habit'],
    ['morphology-inverted', 'function'],
  ]) {
    const p = prepare(probes.find((row) => row.id === 'dev-used-' + key)!);
    const evidenceFor = () =>
      p.tokens[0].map(({ word }) => (word === 'calibrate' ? [{ lemma: word, pos: 'VB', source: 'fixture' }] : []));
    const decision = (arm: 'D' | 'DM') =>
      analyze(p, arm, { evidenceFor }).choices.find((c) => c.cue.family === 'used')!;
    assert.equal(decision('D').selected, null);
    assert.equal(decision('DM').selected, sense);
    assert.match(JSON.stringify(decision('DM').readings), /fixture/);
  }
});
