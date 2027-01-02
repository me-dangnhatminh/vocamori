import assert from 'node:assert/strict';
import { test } from 'node:test';
import { infer, type TraceRow } from './infer.ts';
import { infer as contextual } from '../contextual/infer.ts';
import { methodNames, clauseVariants as variants } from '../shared/methods.ts';

test('clause comparison maintains a stable six-method catalog and refuses labels or duplicate IDs', async () => {
  assert.deepEqual(methodNames(variants), {
    A: 'pattern',
    C: 'pattern-syntax',
    R: 'contextual',
    S: 'contextual-syntax',
    L: 'clause',
    Y: 'clause-syntax',
  });
  const row = { id: 't1', text: 'They met at dawn.' };
  await assert.rejects(infer([{ ...row, ...{ expected: [] } }]));
  await assert.rejects(infer([row, row]));
});

test(
  'clause runs the original controls unchanged, with independent text and trace paths',
  { skip: !process.env.GRAMMAR_PYTHON, timeout: 60000 },
  async () => {
    const input = [
      'They have arrived. We left to buy milk.',
      'How far have you gone?',
      'No notes here.',
      'We left to buy milk. 🥖 We left to buy milk.',
    ].map((text, i) => ({ id: String(i), text }));
    const traces: TraceRow[] = [];
    const rows = await infer(input, traces);
    assert.deepEqual(
      rows.map(({ id, A, C, R, S }) => ({ id, A, C, R, S })),
      await contextual(input),
    );
    assert.deepEqual(
      traces.map((r) => r.id),
      input.map((r) => r.id),
    );
    for (const [i, row] of rows.entries()) {
      assert.equal(row.fallback, undefined);
      for (const k of ['L', 'Y'] as const) {
        const { id } = row;
        const notes = traces[i][k]
          .filter((t) => t.spans.length)
          .map((t) => t.explanation)
          .sort();
        assert.deepEqual(notes, row[k].map((n) => n.explanation).sort(), id);
      }
    }
  },
);
