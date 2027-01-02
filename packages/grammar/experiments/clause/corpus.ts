import { group } from '../shared/evaluation.ts';
import assert from 'node:assert/strict';
import { protocolDigest, sha } from './integrity.ts';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { validate } from '../../scripts/score.ts';
import development from '../../tests/development.json';
import cases from '../../evaluation/cases.json';
import passages from '../../evaluation/passages.json';
import previous from '../contextual/engine/probes.json';
import probes from './probes.json';
import { check, focus, sampleComplete, type Item, type Prediction } from './evaluation/protocol.ts';

type Source = { id: string; origin: string; rights: string; sampling: string; sha256: string; excerpts: string[] };
type Text = { id: string; text: string; pair?: string };
type RawItem = Omit<Item, 'expected' | 'exclude'>;
type Label = Pick<Item, 'expected' | 'exclude'>;
type Sheet = { reader: string; labels: Record<string, Label> };
type Resolution = Label & { reason: string };
type Manifest = {
  sources: Source[];
  independentLabels: boolean;
  labelsAdjudicated: boolean;
  sourcesVerified: boolean;
  similarityReview: Record<string, string>;
};
const filled = (s: unknown): s is string => typeof s === 'string' && !!s.trim();
const digest = (data: unknown) => sha(JSON.stringify(data));

// Only report identifiers. Human curators assess paraphrases, linked sources and shared series.
export function overlaps(rows: Text[], old: Text[]) {
  const normalize = (r: Text) =>
    r.text
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const seen = new Map<string, Text>();
  const index = new Map<string, Set<number>>();
  const catalog: { id: string; pair?: string; grams: Set<string> }[] = [];
  const flags: string[] = [];
  for (const [i, row] of [...old, ...rows].entries()) {
    const words = normalize(row),
      key = words.join(' ');
    const prev = seen.get(key);
    if (i >= old.length && prev && (!row.pair || row.pair !== prev.pair || row.text.trim() === prev.text.trim()))
      throw Error('Repeated text ' + prev.id + ' / ' + row.id);
    const entry = { id: row.id, pair: i < old.length ? undefined : row.pair };
    seen.set(key, { ...entry, text: row.text });
    const grams = new Set<string>();
    for (let j = 4; j < words.length; j++) grams.add(words.slice(j - 4, j + 1).join(' '));
    const counts = new Map<number, number>();
    for (const gram of grams) {
      const matches = index.get(gram) ?? new Set<number>();
      if (i >= old.length) for (const match of matches) counts.set(match, (counts.get(match) ?? 0) + 1);
      matches.add(i);
      index.set(gram, matches);
    }
    for (const [j, n] of counts) {
      const other = catalog[j];
      if (row.pair && row.pair === other.pair) continue;
      if (n / (grams.size + other.grams.size - n) >= 0.2) flags.push(JSON.stringify([other.id, row.id]));
    }
    catalog.push({ ...entry, grams });
  }
  return flags;
}

export function checkSources(rows: RawItem[], sources: Source[]) {
  const bySource = group(
    rows.filter((r) => r.domain),
    (r) => r.source ?? '',
  );
  assert.equal(sources.length, bySource.size);
  for (const key of ['id', 'origin', 'sha256'] as const)
    assert.equal(new Set(sources.map((s) => s[key])).size, sources.length, 'Duplicate ' + key);
  for (const source of sources) {
    const group = bySource.get(source.id);
    assert(
      group && group.length === 3 && group.every((r) => r.cluster === group[0].cluster && r.domain === group[0].domain),
      'Invalid source group',
    );
    assert(
      [source.id, source.origin, source.rights, source.sampling].every(filled) && /^[a-f0-9]{64}$/.test(source.sha256),
      'Missing provenance',
    );
    assert.deepEqual(
      source.excerpts,
      group.map((r) => sha(r.text)),
      source.id,
    );
  }
}

export function adjudicate(rows: RawItem[], first: Sheet, second: Sheet, decisions: Record<string, Resolution>) {
  assert(
    filled(first.reader) && filled(second.reader) && first.reader.trim() !== second.reader.trim(),
    'Distinct readers required',
  );
  const ids = rows.map((r) => r.id).sort();
  for (const sheet of [first, second]) assert.deepEqual(Object.keys(sheet.labels).sort(), ids, 'Incomplete labels');
  const conflicts = ids.filter((id) => !isDeepStrictEqual(first.labels[id], second.labels[id]));
  assert.deepEqual(Object.keys(decisions).sort(), conflicts, 'Resolve exactly the disagreements');
  const validateLabel = (row: RawItem, { expected, exclude }: Label) => {
    for (const n of expected) {
      const t = n.trigger;
      assert(
        t &&
          Number.isInteger(t.start) &&
          Number.isInteger(t.end) &&
          t.start >= 0 &&
          t.start < t.end &&
          t.end <= row.text.length,
        'Invalid trigger ' + row.id,
      );
      assert([n.sense, n.required, n.avoid].every(filled), 'Missing semantic criteria ' + row.id);
    }
    if (!expected.length || (row.target && !expected.some((n) => n.conceptId === row.target)))
      assert(filled(exclude), 'Missing exclusion ' + row.id);
  };
  for (const sheet of [first, second]) {
    validate(rows.map((row) => ({ ...row, expected: sheet.labels[row.id].expected })));
    for (const row of rows) validateLabel(row, sheet.labels[row.id]);
  }
  const merged = rows.map((row) => {
    const resolution = Object.hasOwn(decisions, row.id) ? decisions[row.id] : undefined;
    if (Object.hasOwn(decisions, row.id))
      assert(resolution && filled(resolution.reason), 'Missing adjudication reason');
    const { expected, exclude } = resolution ?? first.labels[row.id];
    validateLabel(row, { expected, exclude });
    return { ...row, expected, ...(exclude ? { exclude } : {}) };
  });
  check(
    merged,
    merged.map(({ id }) => ({ id, A: [], C: [], R: [], S: [], L: [], Y: [] })),
  );
  return merged;
}

function main() {
  const [action, root, pattern, contextual] = process.argv.slice(2);
  assert(
    root && (action === 'audit' || action === 'lock' || action === 'confirm'),
    'Expected audit|lock|confirm directory [pattern-directory contextual-directory]',
  );
  const read = <T>(file: string): T => JSON.parse(readFileSync(resolve(root, file + '.json'), 'utf8'));
  const write = (file: string, value: unknown) =>
    writeFileSync(resolve(root, file + '.json'), JSON.stringify(value) + '\n', { flag: 'wx' });
  if (action !== 'confirm') assert(!existsSync(resolve(root, 'predictions.json')), 'Cannot lock after inference');
  const rows = read<RawItem[]>('items');
  assert(
    rows.every((r) => !('expected' in r || 'exclude' in r)),
    'Keep labels separate',
  );
  validate(rows.map((r) => ({ ...r, expected: [] })));
  const load = (dir: string, manifest: string) => {
    const bytes = readFileSync(resolve(dir, 'inputs.json'));
    const hash = readFileSync(resolve(import.meta.dirname, manifest), 'utf8')
      .split('\n')
      .find((line) => line.endsWith('  inputs.json'))
      ?.slice(0, 64);
    assert.equal(sha(bytes), hash, 'Wrong development inputs');
    return JSON.parse(bytes.toString()) as Text[];
  };
  const history = [
    ...development,
    ...cases,
    ...passages,
    ...previous,
    ...probes,
    ...load(pattern ?? '.tmp/grammar-pattern', '../pattern/evaluation/dataset.sha256'),
    ...load(contextual ?? '.tmp/grammar-contextual', '../contextual/corpus/dataset.sha256'),
  ];
  assert.equal(history.length, 1756, 'Need the complete development history');
  const flags = overlaps(rows, history);
  const inputs = rows.map(({ id, text }) => ({ id, text }));
  const reading = inputs
    .map(({ id, text }) => ({ id, text, order: sha(id) }))
    .sort((a, b) => a.order.localeCompare(b.order))
    .map(({ id, text }) => ({ id, text }));
  if (action === 'audit') {
    write('similarities', flags);
    write('reading', reading);
    return;
  }
  assert.deepEqual(read('similarities'), flags, 'Recheck overlaps');
  assert.deepEqual(read('reading'), reading, 'Labels must cover the audited input');
  const manifest = read<Manifest>('provenance');
  assert(
    manifest.independentLabels === true && manifest.labelsAdjudicated === true && manifest.sourcesVerified === true,
    'Human confirmations required',
  );
  checkSources(rows, manifest.sources);
  for (const key of flags) assert(filled(manifest.similarityReview[key]), 'Review near duplicate ' + key);
  const first = read<Sheet>('first'),
    second = read<Sheet>('second'),
    decisions = read<Record<string, Resolution>>('adjudication');
  const answers = adjudicate(rows, first, second, decisions);
  assert(sampleComplete(answers), 'Incomplete sample');
  for (const target of focus)
    for (const size of ['short', 'embedded'])
      assert(
        answers.some((r) => r.target === target && r.lengthClass === size),
        'Missing focus stratum',
      );
  const lock = {
    kind: 'confirmation',
    protocolSha256: protocolDigest(),
    provenanceSha256: digest(manifest),
    annotationsSha256: digest([first, second, decisions]),
    answersSha256: digest(answers),
    inputsSha256: digest(inputs),
    independentLabels: true,
    labelsAdjudicated: true,
    sourcesVerified: true,
    prelocked: true,
  };
  if (action === 'confirm') {
    assert.deepEqual(read('lock'), lock, 'Changed confirmation inputs');
    assert.equal(digest(read('answers')), lock.answersSha256);
    assert.equal(digest(read('inputs')), lock.inputsSha256);
    const post = read<{ independentReviews: boolean; omissionsVerified: boolean }>('attestation');
    assert(post.independentReviews === true && post.omissionsVerified === true, 'Post-run review incomplete');
    const predictions = read<Prediction[]>('predictions');
    check(answers, predictions);
    write('evidence', {
      ...lock,
      predictionsSha256: digest(predictions),
      independentReviews: true,
      omissionsVerified: true,
    });
    return;
  }
  write('answers', answers);
  write('lock', lock);
  write('inputs', inputs);
}
if (import.meta.main) main();
