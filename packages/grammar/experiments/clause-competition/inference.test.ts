import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeGrammar } from '../../src/index.ts';
import { analyze as contextual } from '../contextual/engine/index.ts';
import { analyze as clause } from '../clause/engine/index.ts';
import { prepare } from '../shared/passage.ts';
import { infer, type TraceRow } from './infer.ts';
import { methods } from './methods.ts';

test('only text and opaque ids reach the six methods', () => {
  const x = { id: 'a', text: 'A test.' };
  assert.throws(() => infer([x, x]));
  assert.throws(() => infer([{ ...x, ...{ target: 'manner' } }]));
  assert.throws(() => infer([{ id: 'b', text: 'x'.repeat(2001) }]));
});
test('offline comparison reproduces frozen controls with or without saved choices', () => {
  const inputs = [
    'There are lamps. They have arrived.',
    '🫐 Have you been waiting? I am used to it.',
    'Nothing here.',
    'She used to work. She used to work.',
  ].map((text, i) => ({ text, id: String(i) }));
  const traces: TraceRow[] = [];
  const results = infer(inputs, traces);
  assert.deepEqual(results, infer(inputs));
  assert.deepEqual(
    traces.map((t) => t.id),
    inputs.map((p) => p.id),
  );
  for (const [i, r] of results.entries()) {
    const p = prepare(inputs[i]);
    assert.deepEqual(Object.keys(r), ['id', ...Object.keys(methods)]);
    assert.deepEqual(r.A, analyzeGrammar(p.text));
    assert.deepEqual(r.R, contextual(p).notes);
    assert.deepEqual(r.L, clause(p).notes);
    assert.deepEqual(r.DM, infer([{ text: p.text, id: 'other' }])[0].DM);
  }
});
