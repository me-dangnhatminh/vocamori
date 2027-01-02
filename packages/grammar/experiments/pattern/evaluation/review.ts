import { read } from '../../shared/evaluation.ts';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { blinded, check, validateDecisions, type Decisions } from './report.ts';

export function reconcile(keys: string[], first: Decisions, second: Decisions, tieBreak: Decisions = {}) {
  const merged: Decisions = {};
  const disputed: string[] = [];
  validateDecisions(keys, first);
  validateDecisions(keys, second);
  for (const key of keys) {
    if (first[key].verdict === second[key].verdict) merged[key] = first[key];
    else if (tieBreak[key]?.reason?.trim()) merged[key] = tieBreak[key];
    else disputed.push(key);
  }
  assert(!disputed.length, 'Unresolved review keys: ' + disputed.join(', '));
  validateDecisions(keys, merged);
  return merged;
}
if (import.meta.main) {
  const [input, output, dest, one, two, tie] = process.argv.slice(2);
  const rows = read(input),
    predictions = read(output);
  check(rows, predictions);
  const bank = blinded(rows, predictions);
  if (one || two) {
    const merged = reconcile(
      bank.map((r) => r.key),
      read(one),
      read(two),
      tie ? read(tie) : {},
    );
    writeFileSync(dest, JSON.stringify(merged, null, 2));
  } else {
    const template = readFileSync(resolve(import.meta.dirname, 'review.html'), 'utf8');
    writeFileSync(
      dest,
      template.replace(/\/\*REVIEW\*\/\s*\[\]/, () => JSON.stringify(bank).replaceAll('<', '\\u003c')),
    );
  }
}
