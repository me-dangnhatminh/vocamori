import assert from 'node:assert/strict';
import { test } from 'node:test';
import { admit, lexicalLabels, intake, receipt } from './intake.ts';
import { digest, protocol, confirmed, type Evidence } from './confirmation.ts';
import { protocolDigest } from '../clause/integrity.ts';
import { resolve } from 'node:path';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import type { Item } from './evaluation/protocol.ts';

test('lexical evidence must be prelabelled for all texts, including negatives', () => {
  const r = { id: 'test', text: 'The way.', domain: 'prose', cluster: 'book', source: 's', expected: [] };
  const mark = {
    target: { start: 4, end: 7 },
    known: false,
    pos: 'NN',
    conceptId: 'manner',
    trigger: { start: 0, end: 3 },
    inflected: false,
    alternatives: ['direction'],
  };
  assert.deepEqual(lexicalLabels([r], { test: [mark] }), [{ ...r, lexical: [mark] }]);
  assert.throws(() => lexicalLabels([r], {}));
  assert.throws(() => lexicalLabels([{ ...r, target: 'manner' }], { test: [] }));
  assert.throws(() => lexicalLabels([r], { test: [mark, mark] }));
  assert.throws(() => lexicalLabels([r], { test: [{ ...mark, target: { start: 2, end: 12 } }] }));
  assert.throws(() => lexicalLabels([r], { test: [{ ...mark, pos: '' }] }));
});
test('confirmation detects any change in a locked file and refuses missing controls', () => {
  const d = mkdtempSync(resolve(tmpdir(), 'comp-'));
  try {
    const path = resolve(d, 'protocol.sha256');
    const original = 'locked';
    writeFileSync(resolve(d, 'rule.ts'), original);
    const { createHash } = require('node:crypto');
    writeFileSync(path, createHash('sha256').update(original).digest('hex') + '  rule.ts\n');
    const hash = protocolDigest(path);
    assert(hash);
    writeFileSync(resolve(d, 'rule.ts'), 'changed');
    assert.throws(() => protocolDigest(path));
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
  const rows: Item[] = [
    { id: 't', text: 'One.', source: 's', cluster: 'a', domain: 'prose', expected: [], lexical: [] },
  ];
  const review = { first: {}, second: {} };
  assert(!confirmed(rows, [], review, []));
  const proof = { kind: 'competition-confirmation', prelocked: true, reviewSha256: digest(review) } as Evidence;
  assert(!confirmed(rows, [], review, [], proof));
});
test('the independent intake requires adjudication and refuses old texts and incomplete samples', () => {
  const row = { id: 'x', text: 'Outside.', domain: 'prose', source: 'a', cluster: 'a' };
  assert.throws(() => admit([row], [{ id: 'old', text: 'OUTSIDE!' }]), /Repeated text/);
  assert.throws(() => admit([{ ...row, ...{ expected: [] } }], []), /labels/);
  assert.throws(() => admit([{ ...row, ...{ lexical: [] } }], []), /labels/);
  assert.throws(() => admit([row], [], true), /840/);
});

test('sealed runner needs only text and lock, refuses input drift or a second run and binds both outputs', () => {
  const d = mkdtempSync(resolve(tmpdir(), 'competition-run-'));
  try {
    const inputs = Array.from({ length: 840 }, (_, i) => ({ id: 'fixture-' + i, text: 'Empty.' }));
    const lock = {
      kind: 'competition-confirmation',
      prelocked: true,
      protocolSha256: protocol(),
      inputsSha256: digest(inputs),
    };
    const path = (s: string) => resolve(d, s + '.json');
    const read = (s: string) => JSON.parse(readFileSync(path(s), 'utf8'));
    writeFileSync(path('lock'), JSON.stringify(lock));
    writeFileSync(path('inputs'), JSON.stringify(inputs.slice(1)));
    assert.throws(() => intake('run', d));
    writeFileSync(path('inputs'), JSON.stringify(inputs));
    intake('run', d);
    assert.equal(read('predictions').length, inputs.length);
    assert.deepEqual(read('receipt'), receipt(lock, read('predictions'), read('traces')));
    assert.notDeepEqual(read('receipt'), receipt(lock, read('predictions'), []));
    assert.throws(() => intake('run', d), /after inference/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('lexical labels use the same contracted auxiliary offsets as the label audit', () => {
  const mark = {
    trigger: { start: 3, end: 5 },
    target: { start: 11, end: 18 },
    conceptId: 'present-perfect-continuous',
    pos: 'VBG',
    known: false,
    inflected: true,
    alternatives: ['nominal'],
  };
  const row = { id: 'sample', text: 'Liz’s been fencing.', domain: 'prose', cluster: 'book', expected: [] };
  assert.equal(lexicalLabels([row], { sample: [mark] })[0].lexical.length, 1);
});
