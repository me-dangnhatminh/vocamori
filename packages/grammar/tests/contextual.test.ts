import { group } from '../experiments/shared/evaluation.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import development from './development.json';
import baseline from '../evaluation/cases.json';
import passages from '../evaluation/passages.json';
import { concepts, normalize } from '../src/index.ts';
import probes from '../experiments/contextual/engine/probes.json';
import { check, domains, type Item } from '../experiments/contextual/evaluation/protocol.ts';

const read = (file: string) => readFileSync(new URL('../experiments/' + file, import.meta.url), 'utf8');
const lines = (file: string) =>
  read(file)
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
const pairs: Item[] = lines('contextual/corpus/cases.jsonl');
const entries: (Omit<Item, 'text'> & { digest: string })[] = lines('contextual/corpus/passages.jsonl');

test('contextual comparison keeps paired examples separate from development, previous cases and readings', () => {
  check(
    pairs,
    pairs.map(({ id }) => ({ id, A: [], C: [], R: [], S: [] })),
  );
  const canonical = (text: string) =>
    normalize(text)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const seen = new Set(
    [...development, ...baseline, ...passages, ...probes, ...lines('pattern/evaluation/cases.jsonl')].map((r) =>
      canonical(r.text),
    ),
  );
  assert.equal(pairs.length, 480);
  assert.equal(new Set([...pairs, ...entries].map((r) => r.id)).size, 660);
  assert.equal(new Set(pairs.map((r) => r.text)).size, 480);
  // Within a pair, the only difference can be punctuation or a subtitle break.
  const owners = new Map<string, string>();
  for (const { id, text, pair } of pairs) {
    assert(!seen.has(canonical(text)), id);
    const key = canonical(text);
    assert.equal(owners.get(key) ?? pair, pair, id);
    owners.set(key, pair!);
  }
  for (const { id, expected } of [...pairs, ...entries])
    for (const label of expected) assert(label.required?.trim() && label.avoid?.trim(), id);
  for (const target of concepts) {
    const rows = pairs.filter((r) => r.target === target);
    const totals = group(rows, (r) => r.relation!);
    assert.deepEqual(
      ['flip', 'positive', 'negative'].map((k) => totals.get(k)?.length),
      [20, 10, 10],
      target,
    );
    assert.equal(rows.filter((r) => r.expected.some((n) => n.conceptId === target)).length, 20, target);
  }
});

test('contextual comparison uses three consecutive records per source and preserves the provisional label snapshots', () => {
  const sources: { cluster: string; domain: string; source: string; sha256: string }[] = JSON.parse(
    read('contextual/corpus/manifest.json'),
  );
  assert.equal(sources.length, 60);
  assert.equal(new Set(sources.map((r) => r.source)).size, 60);
  assert.equal(new Set(entries.map((r) => r.digest)).size, 180);
  const old = new Set(lines('pattern/evaluation/passages.jsonl').map((r) => r.digest));
  for (const r of entries) {
    assert(!('text' in r));
    assert(!old.has(r.digest));
  }
  for (const domain of domains) assert.equal(sources.filter((r) => r.domain === domain).length, 20);
  for (const { cluster, domain, sha256 } of sources) {
    assert.match(sha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(
      entries.filter((r) => r.cluster === cluster && r.domain === domain).map((r) => r.id),
      [1, 2, 3].map((n) => cluster + '-' + n),
    );
  }
  for (const line of read('contextual/corpus/labels.sha256').trim().split('\n')) {
    const [sha, file] = line.split('  ');
    assert.equal(
      createHash('sha256')
        .update(read('contextual/corpus/' + file))
        .digest('hex'),
      sha,
      file,
    );
  }
});
