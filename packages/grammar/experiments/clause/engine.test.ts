import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze as contextual } from '../contextual/engine/index.ts';
import { startModel } from '../pattern/model.ts';
import { prepare, type Annotation } from '../shared/passage.ts';
import { analyze, type Stage } from './engine/index.ts';

const passage = (text: string) => prepare({ id: 'local', text });
const inspect = (text: string, stage: Stage = 'explain') => analyze(passage(text), undefined, { stage, trace: true });
function phrases(text: string, conceptId = 'purpose') {
  const p = passage(text);
  return analyze(p)
    .notes.filter((n) => n.conceptId === conceptId)
    .map((n) => n.spans.map((s) => p.text.slice(s.start, s.end)).join(' … '));
}
const perfect = (text: string) => phrases(text, 'present-perfect');

test('a goal can precede its action or follow a destination without licensing selected complements', () => {
  for (const addition of ['', ' before lunch'])
    assert.deepEqual(phrases('To repair the pump' + addition + ', we packed our tools.'), ['To repair the pump']);
  for (const location of ['', ' to the coast'])
    assert.deepEqual(phrases('We drove' + location + ' to quietly photograph the seals.'), [
      'to quietly photograph the seals',
    ]);
  assert.deepEqual(phrases('We climbed to calibrate the sensor.'), ['to calibrate the sensor']);
  for (const text of [
    'I learned how to repair the pump.',
    'I hoped to repair the pump.',
    'We walked through where to park.',
    'The decision to leave was final.',
    'They awakened to find an empty room.',
    'She was too tired to dance.',
    'I was made to wait.',
  ])
    assert.deepEqual(phrases(text), [], text);
  const t = inspect('To reduce the noise at night, they closed the doors.').traces[0];
  assert.equal(t.roles?.predicate, 8);
  assert.equal(t.roles?.subject, 7);
  assert.equal(t.roles?.verb, 1);
  assert.equal(t.sense, 'goal');
});

test('boundaries preserve lists, particles, restrictive complements, normalized text and repeated occurrences', () => {
  for (const tail of ['', ' named Aurora'])
    assert.deepEqual(phrases('She returned to inspect a boat' + tail + '.'), ['to inspect a boat']);
  assert.deepEqual(phrases('We returned to confirm the gate was open before dusk.'), ['to confirm the gate was open']);
  assert.deepEqual(phrases('I walked to buy flour, pears, and oats at the shop.'), ['to buy flour, pears, and oats']);
  assert.deepEqual(phrases('We stopped to pick it up.'), ['to pick it up']);
  assert.deepEqual(phrases('I went to be picked up by a friend.'), ['to be picked up']);
  const repeat = 'We left to test the high-speed\nrouter.';
  assert.deepEqual(phrases('  🏡 Cafe\u0301. ' + repeat + ' ' + repeat), [
    'to test the high-speed\nrouter',
    'to test the high-speed\nrouter',
  ]);
  const failure = inspect('We left to verify that the.');
  assert.deepEqual(failure.notes, []);
  assert.equal(failure.traces[0].sense, 'goal');
  assert.equal(failure.traces[0].failure, 'span');
  assert.ok(failure.traces[0].spanError);
  assert.deepEqual(failure.traces[0].spans, []);
  assert.equal(failure.traces[0].explanation, null);
  assert.match(inspect('They whispered in order not to disturb the baby.').notes[0].explanation, /để không/);
});

test('a governed participle and possession compete independently of quantifier choice', () => {
  for (const modifier of ['many', 'numerous', 'countless', 'several', 'unexpected'])
    assert.deepEqual(perfect('The crew has surveyed ' + modifier + ' canals.'), ['has surveyed']);
  assert.deepEqual(perfect('They have polished the floors.'), ['have polished']);
  assert.deepEqual(perfect('The files have been checked twice.'), ['have been checked']);
  for (const text of [
    'They have polished floors.',
    'We have our floor polished.',
    'The files have yet to be checked.',
    'The files have yet to actually be checked.',
    'She might have replied.',
    'Has a folder named Documents.',
    'They have been dancing.',
  ])
    assert.deepEqual(perfect(text), [], text);
});

test('question, negation and focus do not depend on the number of spans', () => {
  for (const adverb of ['now somewhat', 'quite', 'rather', 'already']) {
    const statement = 'The volume has ' + adverb + ' decreased.';
    assert.deepEqual(perfect(statement), ['has ' + adverb + ' decreased']);
    assert.doesNotMatch(inspect(statement).notes[0].explanation, /hỏi/);
    const question = 'Has the volume ' + adverb + ' decreased?';
    assert.deepEqual(perfect(question), ['Has … ' + adverb + ' decreased']);
    assert.match(inspect(question).notes[0].explanation, /hay chưa/);
  }
  assert.match(inspect('How often have they practised?').notes[0].explanation, /tần suất/);
  assert.match(inspect('Who has returned?').notes[0].explanation, /Câu hỏi/);
  assert.match(inspect('Have you never visited?').notes[0].explanation, /phủ định/);
  assert.deepEqual(perfect('Never have I seen this.'), ['have … seen']);
  assert.doesNotMatch(inspect('Never have I seen this.').notes[0].explanation, /hỏi/);
});

test('stage invariants, unchanged competitors, signal disabling, and sentence-local fallback', () => {
  const p = passage(
    'There was a light. To clean the mirror in silence, we waited. Has she been running? She used to read. A fan is used to cool it. It must be locked. We have walked.',
  );
  const errors: Annotation[] = [{ error: 'timeout' }, { tags: [], relations: [] }, { error: 'model' }];
  const baseline = contextual(p, undefined, { trace: true });
  const final = analyze(p, undefined, { trace: true });
  const unaffected = (t: { conceptId: string }) => !['purpose', 'present-perfect'].includes(t.conceptId);
  assert.deepEqual(final.notes.filter(unaffected), baseline.notes.filter(unaffected));
  assert.deepEqual(final.traces.filter(unaffected), baseline.traces.filter(unaffected));
  assert.deepEqual(
    final.notes.filter((t) => !unaffected(t)).map((t) => t.conceptId),
    ['purpose', 'present-perfect'],
  );
  for (const stage of ['sense', 'span', 'explain'] as const) {
    const current = analyze(p, undefined, { trace: true, stage });
    assert.deepEqual(analyze(p, errors, { stage, signals: false, trace: true }), current);
    assert.deepEqual(analyze({ ...p, id: 'different' }, undefined, { stage }).notes, current.notes);
    assert.deepEqual(
      current.traces.map((t) => [t.trigger, t.roles, t.sense]),
      final.traces.map((t) => [t.trigger, t.roles, t.sense]),
    );
    const locations = (notes: typeof final.notes) => notes.map((t) => [t.conceptId, t.spans]);
    if (stage !== 'sense') assert.deepEqual(locations(current.notes), locations(final.notes));
    else assert.notDeepEqual(locations(current.notes), locations(final.notes));
  }
  const fallback = analyze(p, errors, { trace: true });
  assert.equal(fallback.fallback, 'timeout,alignment,model,missing,missing,missing,missing');
  assert.deepEqual(fallback.notes, final.notes);
  assert.deepEqual(fallback.traces, final.traces);
});

test('syntax licenses a new verb but cannot settle possession against lexical evidence', () => {
  const p = passage('I stopped to forage. They have striped towels.');
  const tags = (words: string[]) =>
    words.map((t) => ({ tag: t, pos: t === 'NNS' ? 'NOUN' : t === 'VB' ? 'VERB' : 'X' }));
  const signals: Annotation[] = [
    {
      tags: tags(['PRP', 'VBD', 'TO', 'VB', '.']),
      relations: ['nsubj', 'ROOT', 'aux', 'advcl', 'punct'].map((dep) => ({ dep, head: 1 })),
    },
    {
      tags: tags(['PRP', 'VBP', 'VBN', 'NNS', '.']),
      relations: ['nsubj', 'aux', 'ROOT', 'dobj', 'punct'].map((dep) => ({ dep, head: 2 })),
    },
  ];
  const base = analyze(p, undefined, { trace: true });
  assert.equal(base.traces[0].failure, 'role');
  const parsed = analyze(p, signals, { trace: true });
  assert.deepEqual(
    parsed.notes.map((n) => n.conceptId),
    ['purpose'],
  );
  assert.equal(parsed.traces[1].failure, 'abstention');
  assert.ok(parsed.traces[1].evidence.some((e) => e.source === 'spaCy' && e.for === 'perfect'));
  assert.ok(parsed.traces[1].evidence.some((e) => e.against.includes('perfect')));
  assert.deepEqual(analyze(p, [signals[0], { error: 'timeout' }]).notes, parsed.notes);
  assert.deepEqual(analyze(p, signals, { signals: false, trace: true }), base);
});

test(
  'pinned parser supplies aligned evidence and uses the same roles with signals off',
  { skip: !process.env.GRAMMAR_PYTHON, timeout: 60000 },
  async () => {
    const worker = startModel('C');
    try {
      const p = passage(
        'To protect the crops before dawn, we closed the gates. Have they ever been repaired? They have yet to be replaced.',
      );
      const signals = await worker.annotate(p);
      const result = analyze(p, signals, { trace: true });
      assert.equal(result.fallback, undefined);
      assert.deepEqual(
        result.notes.map((t) => t.conceptId),
        ['purpose', 'present-perfect'],
      );
      assert.ok(result.traces.some((t) => t.roles && t.evidence.some((e) => e.source === 'spaCy')));
      assert.deepEqual(analyze(p, signals, { trace: true, signals: false }), analyze(p, undefined, { trace: true }));
    } finally {
      worker.close();
    }
  },
);
