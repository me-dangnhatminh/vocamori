import assert from 'node:assert/strict';
import { normalize, sentences, type Token } from '../../src/tokens.ts';

export type Pos = { tag: string; pos: string };
export type Relation = { head: number; dep: string };
export type Failure = 'alignment' | 'missing' | 'model' | 'timeout' | 'pos-mismatch';
export type Annotation = { tags: Pos[]; relations?: Relation[] } | { error: Failure };
export type Input = { id: string; text: string };
export type Passage = Input & { tokens: Token[][] };

export function prepare({ id, text }: Input): Passage {
  text = normalize(text);
  if (text.length > 2000) throw new RangeError('Grammar input exceeds 2,000 UTF-16 code units');
  return { id, text, tokens: [...sentences(text)] };
}

export function validateInput(rows: unknown): asserts rows is Input[] {
  assert(Array.isArray(rows), 'Expected a JSON array');
  const ids = new Set<string>();
  for (const row of rows) {
    assert(row && typeof row.id === 'string' && row.id.trim() && !ids.has(row.id), 'Missing or duplicate id');
    assert(typeof row.text === 'string' && Object.keys(row).length === 2, 'Only id and text are accepted');
    ids.add(row.id);
  }
}
