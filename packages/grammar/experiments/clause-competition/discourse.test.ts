import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepare } from '../shared/passage.ts';
import probes from './discourse.probes.json';
import { discourse } from './engine/discourse.ts';
import { analyze } from './engine/index.ts';

const rules = { way: discourse, as: discourse, contrast: discourse };
const passage = (key: string) => prepare(probes.find((p) => p.id === 'dev-discourse-' + key)!);

for (const arm of ['D', 'DM'] as const) {
  function check(key: string, senses: (string | null)[], highlights: string[] = []) {
    const p = passage(key);
    const { choices, notes } = analyze(p, arm, { rules });
    assert.deepEqual(
      choices.map((x) => x.selected),
      senses,
      p.text,
    );
    assert.ok(choices.every((x) => !x.spanError && x.readings.length > 1));
    assert.deepEqual(
      notes.flatMap((n) => n.spans.map((s) => p.text.slice(s.start, s.end))),
      highlights,
      p.text,
    );
    return notes;
  }

  test(arm + ' checks whether way fills the object slot, including two uses of the same verb', () => {
    check('route', ['route']);
    check('route-front', ['route']);
    check('method-front', ['method'], ['The way that']);
    check('same-verb', ['method'], ['The way']);
    check('unlisted', ['method'], ['the way']);
    check('regular', ['method'], ['the way']);
    check('idiom', ['idiom']);
    check('way-pair', ['route', 'method'], ['the way in which']);
    assert.match(check('method', ['method'], ['the way'])[0].explanation, /mô tả cách/);
  });

  test(arm + ' distinguishes overlap from reason, attribution and insufficient evidence', () => {
    check('same-time', ['simultaneous'], ['As we were packing']);
    check('bags', ['simultaneous'], ['As we were packing the blue bags']);
    check('bags-fragment', [null]);
    check('time-tail', ['simultaneous'], ['as the train arrived']);
    check('cause', ['cause']);
    check('cause-tail', ['cause']);
    check('source', ['source']);
    check('role', ['role']);
    check('article', ['simultaneous'], ['As a plane landed']);
    check('pair-as', ['source', 'simultaneous'], ['as the boat passed']);
    check('unresolved', [null]);
    check('fragment', [null]);
  });

  test(arm + ' handles fixed phrases locally and preserves independent concessions', () => {
    check('continuation', ['opposition'], ['But']);
    check('complex', ['opposition'], ['But']);
    check('coordination', ['opposition'], ['but']);
    check('lone-but', [null]);
    check('fixed', ['comparison', 'comparison']);
    check('quantity', ['restriction']);
    check('measure', ['restriction']);
    check('exception', ['exception']);
    check('adjectives', ['opposition'], ['but']);
    check('phrase', ['opposition'], ['but']);
    check('finite', ['opposition'], ['but']);
    check('competing', ['opposition'], ['but']);
    const [note] = check('pair-but', ['restriction', 'opposition'], ['but']);
    assert.equal(note.spans[0].start, passage('pair-but').text.lastIndexOf('but'));
    assert.match(check('pair-though', ['comparison', 'comparison'], ['Though'])[0].explanation, /nhượng bộ/);
  });
}

test('DM uses a supplied verb only within the relative clause', () => {
  const p = passage('morphology');
  const evidenceFor = () =>
    p.tokens[0].map(({ word }) => (word === 'quilt' ? [{ lemma: word, pos: 'VB', source: 'fixture' }] : []));
  const decision = (arm: 'D' | 'DM') => analyze(p, arm, { rules, evidenceFor }).choices[0];
  assert.equal(decision('D').selected, null);
  assert.equal(decision('DM').selected, 'method');
  assert.match(JSON.stringify(decision('DM').readings), /fixture/);
});
