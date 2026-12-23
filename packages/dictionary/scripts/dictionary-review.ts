// Select contexts before looking up a word. Keep misses and ordering intact.
// The worksheet is private to the local reviewer and contains only references
// to the test sentences. Never export test text or labels with the dictionary.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createReader, verifySnapshot } from '../src/snapshot.ts';
import { fingerprint } from '../src/probe-storage.ts';
import { corpora } from './prepare-dictionary-inputs.ts';

export function chooseContexts(file: string, conllu: string, count: number) {
  let sentence = 0;
  const refs = conllu.split(/\r?\n/).flatMap((line, i) => {
    if (line.startsWith('# sent_id')) sentence++;
    const [id, word, , pos] = line.split('\t');
    if (!/^\d+$/.test(id) || !['NOUN', 'VERB', 'ADV', 'ADJ'].includes(pos) || !/\p{L}/u.test(word)) return [];
    const rank = createHash('sha256')
      .update('dictionary-review-v1/' + file + '/' + (i + 1))
      .digest('hex');
    return [{ file, rank, line: i + 1, sentence, token: Number(id), word: word.replaceAll('_', ' ') }];
  });
  assert(refs.length >= count, 'Insufficient contexts');
  return refs.sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0)).slice(0, count);
}

function reviewSheet(root: string, tests: string) {
  const dir = join(root, 'snapshot');
  const path = join(dir, 'manifest.json');
  const { datasetVersion } = JSON.parse(readFileSync(path, 'utf8'));
  verifySnapshot(dir, datasetVersion);
  const reader = createReader(dir, datasetVersion);
  try {
    const rows = corpora.slice(1).flatMap(([url, digest]) => {
      const file = basename(url);
      const path = join(tests, file);
      assert.equal(fingerprint(path).sha256, digest);
      const direction = file.startsWith('vi') ? 'vi-en' : 'en-vi';
      return chooseContexts(file, readFileSync(path, 'utf8'), direction === 'vi-en' ? 100 : 50).map(
        ({ rank, word, ...ref }) => ({
          ...ref,
          id: rank,
          direction,
          senses: reader.lookup(direction, word),
          correctPos: null,
          correctLemma: null,
          contextMeaning: null,
          correctOrder: null,
          notes: '',
        }),
      );
    });
    return { datasetVersion, manifestSha256: fingerprint(path).sha256, reviewer: '', rows };
  } finally {
    reader.close();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [root, tests, file] = process.argv.slice(2);
  if (!file) throw Error('Expected REPORTS TESTS NEW_WORKSHEET');
  writeFileSync(file, JSON.stringify(reviewSheet(root, tests), null, 2) + '\n', { flag: 'wx', mode: 0o600 });
}
