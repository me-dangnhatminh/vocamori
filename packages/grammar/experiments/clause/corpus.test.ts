import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adjudicate, checkSources, overlaps } from './corpus.ts';
import { protocolDigest, sha } from './integrity.ts';

test('audit rejects normalized history, flags shared phrases and allows punctuation contrasts only within a pair', () => {
  const first = { id: 'a', text: 'One two three four five six.', pair: 'p' };
  const second = { id: 'b', text: 'One two three four five six?', pair: 'p' };
  assert.deepEqual(overlaps([first, second], []), []);
  assert.throws(() => overlaps([second], [first]), /Repeated text/);
  assert.throws(() => overlaps([first, { ...first, id: 'b' }], []), /Repeated text/);
  assert.throws(() => overlaps([{ id: 'b', text: 'CAFÉ!' }], [{ id: 'a', text: 'cafe\u0301' }]), /Repeated text/);
  assert.deepEqual(overlaps([{ id: 'c', text: 'One two three four five seven' }], [first]), ['["a","c"]']);
});

const rows = ['alpha', 'beta', 'gamma'].map((text) => ({
  id: text,
  text,
  source: 'book',
  domain: 'prose',
  cluster: 'author',
}));
test('provenance binds three ordered excerpts to one source, domain and independent cluster', () => {
  const source = {
    id: 'book',
    origin: 'local fixture',
    rights: 'authored',
    sampling: 'first three',
    sha256: sha('book'),
    excerpts: rows.map((r) => sha(r.text)),
  };
  checkSources(rows, [source]);
  assert.throws(() => checkSources(rows.toReversed(), [source]));
  assert.throws(() => checkSources(rows, [{ ...source, rights: '' }]), /Missing provenance/);
  assert.throws(
    () => checkSources([...rows.slice(0, 2), { ...rows[2], cluster: 'other' }], [source]),
    /Invalid source/,
  );
});

test('independent labels include exclusions, criteria and a reason for each disagreement', () => {
  const blank = { expected: [], exclude: 'none' };
  const span = { start: 0, end: 1 };
  const note = {
    conceptId: 'purpose',
    spans: [span],
    trigger: span,
    sense: 'goal',
    required: 'intent',
    avoid: 'instrument',
  };
  const first = { reader: 'a', labels: { alpha: blank, beta: blank, gamma: blank } };
  const second = { reader: 'b', labels: { ...first.labels, alpha: { expected: [note] } } };
  const resolution = { alpha: { ...blank, reason: 'no action' } };
  assert.deepEqual(
    adjudicate(rows, first, second, resolution),
    rows.map((r) => ({ ...r, ...blank })),
  );
  assert.throws(() => adjudicate(rows, first, first, {}), /Distinct readers/);
  assert.throws(() => adjudicate(rows, first, { ...second, labels: {} }, {}), /Incomplete labels/);
  assert.throws(() => adjudicate(rows, first, second, {}), /Resolve exactly/);
  assert.throws(() => adjudicate(rows, first, second, { alpha: { ...blank, reason: '' } }), /Missing adjudication/);
  assert.throws(
    () => adjudicate(rows, first, second, { alpha: { expected: [], reason: 'test' } }),
    /Missing exclusion/,
  );
  assert.throws(
    () => adjudicate(rows, first, second, { alpha: { expected: [{ ...note, sense: '' }], reason: 'test' } }),
    /Missing semantic/,
  );
  assert.throws(
    () =>
      adjudicate(rows, first, second, {
        alpha: { expected: [{ ...note, trigger: { start: 0, end: 6 } }], reason: 'test' },
      }),
    /Invalid trigger/,
  );
});

test('confirmation checks the files listed in nested manifests', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clause-'));
  try {
    const child = sha('original') + '  rule.ts\n';
    const manifest = sha(child) + '  frozen.sha256\n';
    writeFileSync(join(dir, 'rule.ts'), 'original');
    writeFileSync(join(dir, 'frozen.sha256'), child);
    const path = join(dir, 'protocol.sha256');
    writeFileSync(path, manifest);
    assert.equal(protocolDigest(path), sha(manifest));
    writeFileSync(join(dir, 'rule.ts'), 'edited');
    assert.throws(() => protocolDigest(path), /Changed protocol/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
