import { read } from '../../shared/evaluation.ts';
import assert from 'node:assert/strict';
import { writeFileSync, realpathSync } from 'node:fs';
import {
  form as frozenForm,
  reconcile as frozenReconcile,
  audit,
  type Review,
} from '../../clause/evaluation/review.ts';
import { check, blinded, slots } from './protocol.ts';

// Clause restricts this verdict to simple perfect. Extend only eligibility,
// keeping the original opaque review keys and all displayed content intact.
export function reconcile(bank: ReturnType<typeof blinded>, review: Review) {
  return frozenReconcile(
    bank.map((b) =>
      b.note.conceptId === 'present-perfect-continuous'
        ? { ...b, note: { ...b.note, conceptId: 'present-perfect' } }
        : b,
    ),
    review,
  );
}
function form(bank: ReturnType<typeof blinded>) {
  return frozenForm(bank).replace(
    "note.conceptId !== 'present-perfect'",
    "!['present-perfect','present-perfect-continuous'].includes(note.conceptId)",
  );
}
export { type Review, type Final, type Decisions } from '../../clause/evaluation/review.ts';
if (import.meta.main) {
  const args = process.argv.slice(2);
  assert([3, 5, 6].includes(args.length), 'Expected answers predictions dest [first second [tieBreak]]');
  const [input, output, dest, one, two, tie] = args;
  const rows = read(input),
    predictions = read(output);
  check(rows, predictions);
  const bank = blinded(rows, predictions);
  if (!one) {
    writeFileSync(dest, form(bank));
    writeFileSync(dest + '.audit.json', JSON.stringify(audit(rows, slots(predictions)), null, 2));
  } else {
    assert.notEqual(realpathSync(one), realpathSync(two), 'Two independent reviews required');
    const review: Review = { first: read(one), second: read(two), tieBreak: tie ? read(tie) : {} };
    const { initialAgreement, disputes } = reconcile(bank, review);
    writeFileSync(dest, JSON.stringify({ ...review, initialAgreement, disputes }, null, 2));
  }
}
