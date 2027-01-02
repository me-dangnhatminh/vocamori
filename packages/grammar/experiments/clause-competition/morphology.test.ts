import assert from 'node:assert/strict';
import { test } from 'node:test';
import { snapshot } from './build-morphology.ts';
import data from './data/morphology.json';
import { prepare, type Passage } from '../shared/passage.ts';
import { analyze } from './engine/index.ts';
import { evidenceFor } from './engine/morphology.ts';
import type { Arm } from './engine/types.ts';
import probes from './morphology.probes.json';

const sample = (name: string) => prepare(probes.find(({ id }) => id === 'dev-morph-' + name)!);

test('the exported forms and digests match the local sources', () => {
  assert.deepEqual(data, snapshot());
});

test('preserves alternative tags, separates irregular pasts and participles and requires a licensed stem', () => {
  const p = sample('forms');
  const results = evidenceFor(p, 0);
  assert.equal(results.length, p.tokens[0].length);
  assert.deepEqual(
    results.map((tags) => tags.map((t) => t.lemma + '/' + t.pos).sort()),
    [
      ['work/NN', 'work/VB'],
      ['work/NNS', 'work/VBZ'],
      ['work/VBD', 'work/VBN'],
      ['work/VBG'],
      ['begin/VBD'],
      ['begin/VBN'],
      ['buy/VBD', 'buy/VBN'],
      ['write/VBD'],
      ['write/VBN'],
      [],
      [],
      [],
      [],
    ],
  );
  assert.ok(results.flat().every((e) => e.source.length));
});

test('M and DM augment the same base without changing the lexical controls', () => {
  const p = sample('verb');
  for (const arm of ['M', 'DM'] as const) {
    assert.deepEqual(
      analyze(p, arm).notes.map((n) => n.conceptId),
      ['used-to'],
    );
  }
  for (const arm of ['L', 'D'] as const) assert.deepEqual(analyze(p, arm).notes, []);
});

test('only lexical evidence can affect turn, including comparative adjectives, directions and objects', () => {
  for (const [name, known, augmented] of [
    ['known', 1, 1],
    ['new', 0, 1],
    ['inflected', 0, 1],
    ['unknown', 0, 0],
    ['direction', 0, 0],
    ['object', 0, 0],
  ] as const) {
    const p = sample(name);
    const change = (arm: Arm) => analyze(p, arm).notes.filter((n) => n.conceptId === 'turn-change');
    assert.equal(change('L').length, known, name);
    assert.deepEqual(change('D'), change('L'));
    assert.equal(change('M').length, augmented, name);
    assert.deepEqual(change('DM'), change('M'));
  }
  assert.ok(evidenceFor(sample('inflected'), 0)[3].some((e) => e.lemma === 'quiet' && e.pos === 'JJ'));
});

test('empty evidence preserves every field, even with inversion, repeated cues and overlapping notes', () => {
  const p = sample('empty');
  for (const evidenceFor of [() => [], (p: Passage, sentence: number) => p.tokens[sentence].map(() => [])]) {
    assert.deepEqual(analyze(p, 'M', { evidenceFor }), analyze(p, 'L'));
    assert.deepEqual(analyze(p, 'DM', { evidenceFor }), analyze(p, 'D'));
  }
});

test('only the eight allowed concepts may see the extra tags', () => {
  const p = sample('control-all');
  const unchanged = (arm: Arm) =>
    analyze(p, arm).notes.filter((n) => ['existential', 'purpose', 'modal-passive', 'too-to'].includes(n.conceptId));
  assert.deepEqual(
    unchanged('L').map((n) => n.conceptId),
    ['existential', 'modal-passive', 'too-to', 'purpose'],
  );
  for (const arm of ['M', 'D', 'DM'] as const) assert.deepEqual(unchanged(arm), unchanged('L'));
});
