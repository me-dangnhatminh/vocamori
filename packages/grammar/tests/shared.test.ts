import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bootstrap, draws } from '../experiments/shared/bootstrap.ts';
import { evaluateSets, pairs } from '../experiments/shared/evaluation.ts';
import { prepare, validateInput } from '../experiments/shared/passage.ts';

test('shared preparation keeps model inputs label-free and measures normalized UTF-16 text', () => {
  const input = { id: 'row', text: '  Cafe\u0301.  ' };
  validateInput([input]);
  assert.equal(prepare(input).text, 'Café.');
  assert.throws(() => validateInput([input, input]), /duplicate id/);
  assert.throws(() => validateInput([{ ...input, target: 'purpose' }]), /Only id and text/);
  assert.equal(prepare({ ...input, text: '😀'.repeat(1000) }).text.length, 2000);
  assert.throws(() => prepare({ ...input, text: '😀'.repeat(1000) + 'a' }), RangeError);
});

test('case, passage and domain reports retain input order and match each trace to its prediction', () => {
  const rows = [{ domain: 'books' }, {}, { domain: 'talks' }, { domain: 'books' }];
  const results = evaluateSets(
    rows,
    ['a', 'b', 'c', 'd'],
    [1, 2, 3, 4],
    ['books', 'missing'],
    (items, outputs, traces) => items.map((_, i) => [outputs[i], traces?.[i]]),
  );
  assert.deepEqual(results, {
    cases: [['b', 2]],
    passages: [
      ['a', 1],
      ['c', 3],
      ['d', 4],
    ],
    books: [
      ['a', 1],
      ['d', 4],
    ],
  });
  assert.deepEqual(
    evaluateSets([{}], ['a'], undefined, [], (_, __, traces) => traces),
    { cases: undefined },
  );
});

test('a pair fails once if either member has an extra or missing note', () => {
  const pair = { pair: 'flip-1', target: 'purpose', relation: 'flip' };
  const clean = { fp: 0, fn: 0 };
  const result = pairs([pair, {}, pair], [clean, clean, { fp: 1, fn: 1 }]);
  assert.deepEqual(result.byRelation.flip, { passed: 0, total: 1 });
  assert.deepEqual(result.byTarget.purpose, result.byRelation.flip);
  assert.deepEqual(result.failed, ['flip-1']);
});

test('bootstrap keeps clusters whole within each stratum and excludes undefined rates', () => {
  const rows = [
    { stratum: 'a', cluster: 'one', counts: [1, 0] },
    { stratum: 'a', cluster: 'one', counts: [-1, 0] },
    { stratum: 'a', cluster: 'two', counts: [0, 1] },
    { stratum: 'b', cluster: 'one', counts: [3, 0] },
  ];
  const sample = () => bootstrap(rows, ([net, count]) => [net, count / count, NaN]);
  const result = sample();
  assert.deepEqual(result, sample());
  assert.equal(result.clusters, 3);
  assert.equal(result.strata, 2);
  assert.deepEqual(result.ci[0], { valid: draws, low: 3, high: 3 });
  assert.ok(result.ci[1].valid > 0 && result.ci[1].valid < draws);
  assert.deepEqual(result.ci[2], { valid: 0, low: null, high: null });
});
