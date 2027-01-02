import { location, read } from '../../shared/evaluation.ts';
import assert from 'node:assert/strict';
import { writeFileSync, realpathSync } from 'node:fs';
import * as base from '../../contextual/evaluation/review.ts';
import { arms, blinded, check, type Item, type Prediction } from './protocol.ts';

export type Decisions = Record<
  string,
  { verdict: 'ok' | 'wrong' | 'reversed' | 'statementAsQuestion'; reason: string }
>;
export type Review = { first: Decisions; second: Decisions; tieBreak?: Decisions };

export function reconcile(bank: ReturnType<typeof blinded>, { first, second, tieBreak = {} }: Review) {
  const keys = bank.map((n) => n.key);
  const perfect = new Set(bank.filter((n) => n.note.conceptId === 'present-perfect').map((n) => n.key));
  function validate(entries: Decisions, expected: string[]) {
    assert(entries && typeof entries === 'object' && !Array.isArray(entries), 'Missing review');
    const allowed = new Set(expected);
    for (const [key, d] of Object.entries(entries)) {
      assert(allowed.has(key), 'Unexpected key ' + key);
      assert(
        d &&
          (['ok', 'wrong', 'reversed'].includes(d.verdict) ||
            (d.verdict === 'statementAsQuestion' && perfect.has(key))) &&
          typeof d.reason === 'string' &&
          d.reason.trim(),
        'Invalid verdict or reason ' + key,
      );
    }
    const missing = expected.filter((k) => !Object.hasOwn(entries, k));
    assert(!missing.length, 'Missing verdicts · ' + missing.join(', '));
  }
  validate(first, keys);
  validate(second, keys);
  const disputes = keys.filter((k) => first[k].verdict !== second[k].verdict);
  validate(tieBreak, disputes);
  const agreed = keys.length - disputes.length;
  const merged = { ...first, ...tieBreak };
  const asQuestions = new Set(keys.filter((k) => merged[k].verdict === 'statementAsQuestion'));
  const decisions: base.Decisions = Object.fromEntries(
    keys.map((k) => {
      const { verdict, reason } = merged[k];
      return [k, { verdict: verdict === 'statementAsQuestion' ? 'wrong' : verdict, reason }];
    }),
  );
  return {
    initialAgreement: { agreed, total: keys.length, rate: keys.length ? agreed / keys.length : null },
    disputes,
    decisions,
    asQuestions,
  };
}
export type Final = ReturnType<typeof reconcile>;

export function form(bank: ReturnType<typeof blinded>) {
  return base
    .form(bank)
    .replace(
      '</style>',
      'select, input, footer label { max-width: 100%; box-sizing: border-box; } h2, small { overflow-wrap: anywhere; }</style>',
    )
    .replace(
      '<option value="wrong">',
      '<option value="statementAsQuestion">Câu kể thành câu hỏi</option><option value="wrong">',
    )
    .replace(
      "el('decision').value = answers",
      "el('decision').querySelector('[value=statementAsQuestion]').hidden = note.conceptId !== 'present-perfect'; el('decision').value = answers",
    )
    .replace("['ok', 'wrong', 'reversed']", "['ok', 'wrong', 'reversed', 'statementAsQuestion']");
}

// Separate the audit of omissions and empty results from semantic scoring.
// Each context appears once regardless of how many arms missed a location.
export function audit(rows: Item[], predictions: Prediction[]) {
  return rows.flatMap(({ text, expected }, i) => {
    const notes = arms.map((a) => new Set(predictions[i][a].map(location)));
    const missing = expected.filter((label) => notes.some((ns) => !ns.has(location(label))));
    const empty = notes.some((ns) => !ns.size);
    return empty || missing.length || !expected.length ? [{ text, empty, missing, unlabelled: !expected.length }] : [];
  });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const [input, output, dest, one, two, tie] = args;
  assert([3, 5, 6].includes(args.length), 'Expected answers predictions dest [first second [tieBreak]]');
  const rows = read(input),
    predictions = read(output);
  check(rows, predictions);
  const bank = blinded(rows, predictions);
  if (!one) {
    writeFileSync(dest, form(bank));
    writeFileSync(dest + '.audit.json', JSON.stringify(audit(rows, predictions), null, 2));
  } else {
    assert.notEqual(realpathSync(one), realpathSync(two), 'Two independent reviews required');
    const review: Review = { first: read(one), second: read(two), tieBreak: tie ? read(tie) : {} };
    const { initialAgreement, disputes } = reconcile(bank, review);
    writeFileSync(dest, JSON.stringify({ ...review, initialAgreement, disputes }, null, 2));
  }
}
