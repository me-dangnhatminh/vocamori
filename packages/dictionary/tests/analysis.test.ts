import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeSourceText, deriveLemmaCandidates } from '../src/analysis.ts';

test('morphology helpers resolve irregular lemmas and silent-e stems', () => {
  assert.ok(deriveLemmaCandidates('wrote').includes('write'));
  assert.equal(deriveLemmaCandidates('making')[1], 'make');
});

test('source text analysis identifies grammar patterns and excludes stop words from key terms', () => {
  const analysis = analyzeSourceText('There is a telescope by the window.');
  assert.equal(analysis.grammarPatterns[0]?.pattern, 'There + be (Existential clause)');
  assert.ok(analysis.keyTerms.every(({ word }) => word.toLowerCase() !== 'there'));
  assert.ok(!analyzeSourceText('A short and simple sentence.').grammarPatterns[0]!.explanation.includes('{'));
});
