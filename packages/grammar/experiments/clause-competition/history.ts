import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sha } from '../clause/integrity.ts';

export const patternManifest = '../pattern/evaluation/dataset.sha256';
export const contextualManifest = '../contextual/corpus/dataset.sha256';

export function verifiedJson<T>(dir: string, path: string, name: string): T {
  const bytes = readFileSync(resolve(dir, name));
  const expected = readFileSync(resolve(import.meta.dirname, path), 'utf8')
    .split('\n')
    .find((line) => line.endsWith('  ' + name))
    ?.slice(0, 64);
  assert.equal(sha(bytes), expected, 'Changed historical data ' + name);
  return JSON.parse(bytes.toString());
}
