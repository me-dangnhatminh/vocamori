import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeGrammar, type Note } from '../../src/index.ts';
import { prepare, startModel, type Annotation, type Input, type Passage, type Failure } from './model.ts';
import { detect } from './signals.ts';

export type Prediction = { id: string; A: Note[]; B: Note[]; C: Note[]; fallback?: string };
export function validateInput(rows: unknown): asserts rows is Input[] {
  assert(Array.isArray(rows), 'Expected a JSON array');
  const ids = new Set<string>();
  for (const row of rows) {
    assert(row && typeof row.id === 'string' && row.id.trim() && !ids.has(row.id), 'Missing or duplicate id');
    assert(typeof row.text === 'string' && Object.keys(row).length === 2, 'Only id and text are accepted');
    ids.add(row.id);
  }
}

export function compare(
  { id, text, tokens }: Passage,
  pos: Annotation[],
  parsed: Annotation[],
  regression = false,
): Prediction {
  const A = analyzeGrammar(text);
  const B: Note[] = [];
  const C: Note[] = [];
  const failures: Failure[] = [];
  const disabled: Note[] = [];
  for (const [i, ts] of tokens.entries()) {
    const b = pos[i],
      c = parsed[i];
    if (regression) disabled.push(...detect(text, ts));
    if (
      !b ||
      !c ||
      'error' in b ||
      'error' in c ||
      !c.relations ||
      b.tags.some((t, j) => t.tag !== c.tags[j]?.tag || t.pos !== c.tags[j]?.pos)
    ) {
      failures.push(
        !b || !c
          ? 'missing'
          : 'error' in b
            ? b.error
            : 'error' in c
              ? c.error
              : !c.relations
                ? 'missing'
                : 'pos-mismatch',
      );
      const original = A.filter((n) => n.spans[0].start >= ts[0].start && n.spans[0].start < ts.at(-1)!.end);
      B.push(...original);
      C.push(...original);
      continue;
    }
    const notes = detect(text, ts, b.tags);
    if (regression) assert.deepEqual(detect(text, ts, c.tags), notes, id);
    B.push(...notes);
    C.push(...detect(text, ts, c.tags, c.relations));
  }
  if (regression) assert.deepEqual(disabled, A, id);
  return { id, A, B, C, ...(failures.length ? { fallback: failures.join(',') } : {}) };
}

export async function infer(input: Input[], regression = false) {
  validateInput(input);
  const rows: Prediction[] = [];
  const b = startModel('B'),
    c = startModel('C');
  try {
    for (const row of input) {
      const passage = prepare(row);
      const [pos, parsed] = await Promise.all([b.annotate(passage), c.annotate(passage)]);
      rows.push(compare(passage, pos, parsed, regression));
    }
  } finally {
    b.close();
    c.close();
  }
  return rows;
}

if (import.meta.main) {
  const input = JSON.parse(readFileSync(process.argv[2] ?? 0, 'utf8'));
  console.log(JSON.stringify(await infer(input)));
}
