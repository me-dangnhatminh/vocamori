import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepare } from '../shared/passage.ts';
import { analyze } from './engine/index.ts';
import { perfect } from './engine/perfect.ts';
import type { Evidence } from './engine/types.ts';
import probes from './perfect.probes.json';

function run(name: string, arm: 'D' | 'DM', tags: Record<string, string[]> = {}) {
  const p = prepare(probes.find(({ id }) => id === 'dev-perfect-' + name)!);
  const result = analyze(p, arm, {
    rules: { perfect },
    evidenceFor: (_, s) =>
      p.tokens[s].map(({ word }) => (tags[word] ?? []).map((pos): Evidence => ({ pos, lemma: word, source: 'test' }))),
  });
  const notes = result.notes.filter((n) => n.conceptId.startsWith('present-perfect'));
  const highlights = notes.map((n) => [n.conceptId, ...n.spans.map(({ start, end }) => p.text.slice(start, end))]);
  return { ...result, highlights };
}

const simple = 'present-perfect';
const ongoing = 'present-perfect-continuous';
for (const arm of ['D', 'DM'] as const) {
  test(arm + ' compares both perfect readings for one auxiliary, preserving state boundaries', () => {
    for (const [name, id, phrase] of [
      ['athlete', ongoing, 'has been fencing'],
      ['sport', simple, 'has been'],
      ['object', ongoing, 'has been annoying'],
      ['degree', simple, 'has been'],
      ['variant', simple, 'has been'],
      ['activity-object', ongoing, 'has been attracting'],
      ['activity-duration', ongoing, 'has been growing'],
      ['pronoun', simple, 'has been'],
      ['meeting', ongoing, 'have been meeting'],
      ['nominal-object', simple, 'has been'],
    ]) {
      const { choices, highlights } = run(name, arm, { fencing: ['NN', 'VBG'], annoying: ['JJ', 'VBG'] });
      assert.deepEqual(highlights, [[id, phrase]], name);
      assert.equal(choices.length, 1);
      assert.ok([simple, ongoing].every((id) => choices[0].readings.some((r) => r.conceptId === id)));
    }
    const fragment = run('subjectless', arm);
    assert.deepEqual(fragment.highlights, []);
    assert.equal(fragment.choices[0].selected, null);
    const ambiguous = run('unclear', arm);
    assert.deepEqual(ambiguous.highlights, []);
    assert.equal(ambiguous.choices[0].selected, null);
    assert.ok(ambiguous.choices[0].reason);
  });
  test(arm + ' preserves inversion, question focus, passive participles and negation', () => {
    const question = run('inverted', arm);
    assert.deepEqual(question.highlights, [[ongoing, 'hasn’t', 'been annoying']]);
    assert.match(question.notes[0].explanation, /bao lâu.*phủ định/);
    const state = run('inverted-state', arm);
    assert.deepEqual(state.highlights, [[simple, 'Has', 'always been']]);
    assert.match(state.notes[0].explanation, /hỏi xem/);
    const passive = run('passive', arm);
    assert.deepEqual(passive.highlights, [[simple, 'Has', 'not been repaired']]);
    assert.match(passive.notes[0].explanation, /hỏi xem.*phủ định/);
    const negative = run('negation', arm);
    assert.deepEqual(negative.highlights, [[ongoing, 'have not been training']]);
    assert.match(negative.notes[0].explanation, /phủ định/);
  });
  test(arm + ' distinguishes possession from abstention and keeps independent occurrences', () => {
    const possession = run('possession', arm);
    assert.equal(possession.choices[0].selected, 'possession');
    assert.deepEqual(possession.highlights, []);
    for (const name of ['attribute', 'modal']) assert.deepEqual(run(name, arm).highlights, []);
    assert.deepEqual(run('pair', arm).highlights, [
      [ongoing, '’s been cycling'],
      [simple, 'has been'],
    ]);
    assert.deepEqual(
      run('independent', arm).notes.map((n) => n.conceptId),
      [simple, 'be-used-to'],
    );
  });
  test(arm + ' counts statements incorrectly explained as questions separately', () => {
    assert.deepEqual(run('fronted', arm).highlights, [[ongoing, 'have', 'been working']]);
    assert.deepEqual(run('adverb', arm).highlights, [[ongoing, 'have recently been skating']]);
    const errors = probes
      .filter((p) => p.text.endsWith('.'))
      .flatMap((p) =>
        run(p.id.slice('dev-perfect-'.length), arm).notes.filter(
          (n) => n.conceptId.startsWith(simple) && /hỏi/.test(n.explanation),
        ),
      );
    assert.equal(errors.length, 0);
  });
}

test('only DM uses supplied participle evidence with a subject and an object', () => {
  const tags = { outgrown: ['VBN'] };
  assert.deepEqual(run('irregular', 'D', tags).highlights, []);
  assert.deepEqual(run('irregular', 'DM', tags).highlights, [[simple, 'have outgrown']]);
});
