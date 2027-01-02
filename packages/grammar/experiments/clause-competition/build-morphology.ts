import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { irregular, silentE } from '../../../dictionary/src/morphology-data.ts';

function digest(bytes: string | Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function snapshot() {
  const sources = ['packages/dictionary/src/morphology-data.ts', 'packages/grammar/data/en/lexicon.json'].map(
    (path) => ({
      path,
      sha256: digest(readFileSync(new URL('../../../../' + path, import.meta.url))),
    }),
  );
  const data = { irregular, silentE };
  return { version: '1.0.0', sources, sha256: digest(JSON.stringify(data)), data };
}

if (import.meta.main)
  writeFileSync(new URL('data/morphology.json', import.meta.url), JSON.stringify(snapshot(), null, 2) + '\n');
