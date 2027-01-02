import { read } from '../../shared/evaluation.ts';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { blinded, check } from './protocol.ts';

export type Decisions = Record<string, { verdict: 'ok' | 'wrong' | 'reversed'; reason: string }>;
export type Review = { first: Decisions; second: Decisions; tieBreak?: Decisions };

function validate(keys: string[], entries: Decisions, name: string) {
  assert(entries && typeof entries === 'object' && !Array.isArray(entries), 'Missing ' + name);
  const valid = new Set(keys);
  for (const [key, d] of Object.entries(entries)) {
    assert(valid.has(key), 'Unexpected key ' + key);
    assert(
      d && ['ok', 'wrong', 'reversed'].includes(d.verdict) && typeof d.reason === 'string' && d.reason.trim(),
      'Invalid verdict or reason ' + key,
    );
  }
  const missing = keys.filter((k) => !Object.hasOwn(entries, k));
  assert(!missing.length, name + ' missing ' + missing.length + ' · ' + missing.join(', '));
}

export function reconcile(keys: string[], { first, second, tieBreak = {} }: Review) {
  validate(keys, first, 'Reader 1');
  validate(keys, second, 'Reader 2');
  const disputes = keys.filter((k) => first[k].verdict !== second[k].verdict);
  validate(disputes, tieBreak, 'Adjudication');
  const agreed = keys.length - disputes.length;
  return {
    initialAgreement: { agreed, total: keys.length, rate: keys.length ? agreed / keys.length : null },
    disputes,
    merged: { ...first, ...tieBreak },
  };
}

export function form(bank: ReturnType<typeof blinded>) {
  const template = readFileSync(resolve(import.meta.dirname, '../../pattern/evaluation/review.html'), 'utf8');
  return template
    .replace('<p id="explanation"></p>', '<p id="explanation"></p><p id="criteria"></p>')
    .replace("el('label').textContent", "el('criteria').textContent = bank[pos].criteria; el('label').textContent")
    .replace('Lý do nếu sai', 'Lý do cho đánh giá này (bắt buộc)')
    .replace("answers[key]?.verdict === 'ok' || ", '')
    .replace(/\/\*REVIEW\*\/\s*\[\]/, () => JSON.stringify(bank).replaceAll('<', '\\u003c'));
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const [input, output, dest, one, two, tie] = args;
  assert([3, 5, 6].includes(args.length), 'Expected answers predictions dest [first second [tieBreak]]');
  const rows = read(input),
    predictions = read(output);
  check(rows, predictions);
  const bank = blinded(rows, predictions);
  if (!one) writeFileSync(dest, form(bank));
  else {
    assert.notEqual(resolve(one), resolve(two), 'Two independent reviews required');
    const review: Review = { first: read(one), second: read(two), tieBreak: tie ? read(tie) : {} };
    const { initialAgreement, disputes } = reconcile(
      bank.map((r) => r.key),
      review,
    );
    writeFileSync(dest, JSON.stringify({ ...review, initialAgreement, disputes }, null, 2));
  }
}
