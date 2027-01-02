import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { prepare, type Input } from '../../pattern/model.ts';
import { createRunner } from './infer.ts';
import type { Lexicon } from './lookup.ts';
import { methods, type Prediction } from './report.ts';

// Exploratory diagnostic AFTER scoring. Remove one (word, group) at every
// occurrence in this input. No answer, trace or diagnostic can affect the score.
export function inspectChanges(index: Lexicon, inputs: Input[], predictions: Prediction[]) {
  assert.equal(inputs.length, predictions.length);
  const entries = new Map(index.entries);
  const verbs = new Set(index.verbs);
  const changes = [];
  for (const [i, { id, notes }] of predictions.entries()) {
    assert.equal(id, inputs[i].id);
    const p = prepare(inputs[i]);
    const words = new Set(p.tokens.flat().map((t) => t.word));
    for (const method of methods) {
      const after = notes[`${method}+`];
      if (isDeepStrictEqual(notes[method], after)) continue;
      const sensitive = [];
      for (const word of words) {
        const groups = entries.get(word);
        if (!groups) continue;
        for (const group of groups) {
          if (method === 'A' && (group !== 'v' || !verbs.has(word))) continue;
          entries.set(
            word,
            groups.filter((g) => g !== group),
          );
          const subset = { entries, verbs: method === 'A' ? index.verbs.filter((w) => w !== word) : index.verbs };
          const without = createRunner(subset, method, 'full')(p).notes;
          entries.set(word, groups);
          if (!isDeepStrictEqual(after, without)) sensitive.push({ word, group, without });
        }
      }
      changes.push({ id, method, sensitive });
    }
  }
  return changes;
}
