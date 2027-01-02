import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadIndex, project } from './lookup.ts';
import { data } from '../../src/data.ts';
import { analyzeGrammar } from '../../src/index.ts';
import { prepare } from '../shared/passage.ts';
import { analyze as contextual } from '../contextual/engine/index.ts';
import { analyze } from '../clause-competition/engine/index.ts';
import { families } from '../clause-competition/engine/candidates.ts';
import { evidenceFor } from '../clause-competition/engine/morphology.ts';
import { methods } from './config.ts';
import { createRunner } from './infer.ts';
import probes from '../clause-competition/morphology.probes.json';

test('projection merges spelling collisions, deduplicates groups and accounts for every row', () => {
  const { entries, counts } = project([
    ['O’Clock', ['n', 'v', 'n', 'adv']],
    ["o'clock", ['adj']],
    ['cafe\u0301', ['v']],
    ["she's", ['v']],
    ['many words', ['n']],
    ['two-words', ['adj']],
    ['!', ['n']],
    ['quickly', ['adv']],
  ]);
  assert.deepEqual(
    [...entries],
    [
      ['café', ['v']],
      ["o'clock", ['v', 'adj', 'n']],
    ],
  );
  assert.deepEqual(counts, {
    total: 8,
    kept: 3,
    duplicates: 1,
    keys: 2,
    nonWord: 1,
    multipleTokens: 3,
    unsupported: 1,
    verbs: 1,
    unrepresentable: 1,
  });
});

test('a missing, incomplete or stale index cannot feed inference', () => {
  const dir = mkdtempSync(join(tmpdir(), 'grammar-index-'));
  try {
    const file = join(dir, 'index.json');
    assert.throws(() => loadIndex(file));
    writeFileSync(file, '[]');
    assert.throws(() => loadIndex(file));
    writeFileSync(file + '.manifest.json', JSON.stringify({ source: { datasetVersion: '1' }, sha256: 'stale' }));
    assert.throws(() => loadIndex(file), /index/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Release binaries live outside the repository. Exercise the actual Node SQLite path when supplied.
const snapshot = process.env.GRAMMAR_DICTIONARY_SNAPSHOT;
if (snapshot)
  test('the pinned export repeats exactly and rejects drift before inference', () => {
    const dir = mkdtempSync(join(tmpdir(), 'grammar-release-'));
    try {
      const out = join(dir, 'index.json');
      const copy = join(dir, 'snapshot');
      cpSync(snapshot, copy, { recursive: true });
      const build = () => spawnSync('node', [join(import.meta.dirname, 'export.ts'), copy, out], { encoding: 'utf8' });
      const first = build();
      assert.equal(first.status, 0, first.stderr);
      const index = loadIndex(out);
      assert.equal(index.manifest.counts.total, 123709);
      assert.equal(index.manifest.notice, readFileSync(join(copy, 'NOTICE.txt'), 'utf8'));
      const bytes = readFileSync(out);
      bytes[0] ^= 1;
      writeFileSync(out, bytes);
      assert.throws(() => loadIndex(out), /index/);
      const second = build();
      assert.equal(second.status, 0, second.stderr);
      assert.equal(loadIndex(out).sha256, index.sha256);

      const extra = join(copy, 'extra');
      writeFileSync(extra, '');
      assert.match(build().stderr, /Invalid package/);
      rmSync(extra);
      const notice = join(copy, 'NOTICE.txt');
      writeFileSync(notice, 'X' + index.manifest.notice.slice(1));
      assert.match(build().stderr, /Wrong dictionary asset: NOTICE.txt/);
      rmSync(notice);
      assert.notEqual(build().status, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

const passage = (text: string) => prepare({ id: 'synthetic', text });
const dictionary = project([
  ['work', ['n', 'v', 'adj']],
  ['wrote', ['v', 'n']],
  ['read', ['v']],
  ['quibble', ['n', 'v']],
  ['café', ['v']],
  ['leaden', ['adj']],
  ['ice cream', ['n']],
  ['h2o', ['n']],
]);

test('retain irregular evidence, collapse duplicate lemmas and report alternative tags in order', () => {
  const p = passage('Work wrote read quibble quibbled ice cream H2O.');
  const previous = evidenceFor(p, 0);
  const m = createRunner(dictionary, 'M', 'full')(p, true);
  assert.deepEqual(m.tokens, createRunner(dictionary, 'DM', 'full')(p, true).tokens);
  const [work, wrote, read, quibble, ...other] = m.tokens;
  assert.deepEqual(work.merged.slice(0, previous[0].length), previous[0]);
  assert.deepEqual(
    work.merged.map((t) => t.pos),
    ['VB', 'NN', 'JJ'],
  );
  assert.deepEqual(work.annotation, { tag: 'VB', pos: 'ADJ' });
  assert.ok(work.narrowed);
  assert.deepEqual(wrote.groups, ['v', 'n']);
  assert.deepEqual(
    wrote.eligible.map((t) => t.pos),
    ['NN'],
  );
  assert.deepEqual(
    wrote.merged.map((t) => [t.lemma, t.pos]),
    [
      ['write', 'VBD'],
      ['wrote', 'NN'],
    ],
  );
  assert.deepEqual(read.merged, previous[2]);
  assert.deepEqual(
    quibble.received.map((t) => t.pos),
    ['VB', 'NN'],
  );
  assert.ok(other.every((t) => !t.eligible.length));
  const r = createRunner(dictionary, 'R', 'full')(p, true);
  assert.deepEqual(r.tokens[1].merged, wrote.eligible);
  assert.ok(r.tokens[1].merged.every((t) => t.source === 'dictionary-v2.0.0'));
  assert.deepEqual(r.tokens[1].annotation, { tag: 'NN', pos: 'NOUN' });
});

test('same verb-only supplement before merging across methods, Pattern accepts only lexicon-compatible VB', () => {
  const p = passage('🧭 They used to quibble. Work read wrote café leaden.');
  const verbs = createRunner(dictionary, 'A', 'full')(p, true);
  assert.ok(verbs.notes.some((n) => n.conceptId === 'used-to'));
  assert.deepEqual(
    verbs.tokens.flatMap((t) => t.received.map((e) => e.lemma)),
    ['quibble', 'work', 'read'],
  );
  assert.deepEqual(
    verbs.tokens.find((t) => t.word === 'café')?.ignored.map((e) => e.pos),
    ['VB'],
  );
  assert.deepEqual(createRunner(dictionary, 'A', 'verbs')(p, true), verbs);
  for (const method of methods) {
    const run = createRunner(dictionary, method, 'verbs')(p, true);
    assert.deepEqual(
      run.tokens.map((t) => t.received),
      verbs.tokens.map((t) => t.received),
    );
    assert.ok(
      run.notes.some((n) => n.conceptId === 'used-to'),
      method,
    );
  }
});

test('disabling the supplement and missing words recover every baseline field, without order or tracing effects', () => {
  const saved = structuredClone(data);
  const p = passage('🧭 They used to quibble. The sky turned leaden. Has she been working?');
  const controls = {
    A: analyzeGrammar(p.text),
    R: contextual(p).notes,
    M: analyze(p, 'M').notes,
    DM: analyze(p, 'DM').notes,
  };
  const runs = methods.map((method) => createRunner(dictionary, method, 'full')(p, true));
  for (const method of [...methods].reverse()) {
    const run = createRunner(dictionary, method, 'full')(p);
    assert.deepEqual(run.notes, runs[methods.indexOf(method)].notes);
    assert.ok(run.notes.some((n) => n.conceptId === 'used-to'));
    assert.deepEqual(createRunner(undefined, method, 'base')(p).notes, controls[method]);
    assert.deepEqual(createRunner(dictionary, method, 'base')(p, true).notes, controls[method]);
    assert.deepEqual(createRunner(project([]), method, 'full')(p).notes, controls[method]);
  }
  assert.deepEqual(data, saved);
  assert.deepEqual(analyzeGrammar(p.text), controls.A);
  assert.deepEqual(
    runs[0].notes.filter((n) => n.conceptId === 'turn-change'),
    controls.A.filter((n) => n.conceptId === 'turn-change'),
  );
});

test('Clause controls stay frozen and both augmented arms share turn-change', () => {
  const p = passage(probes.find((row) => row.id === 'dev-morph-control-all')!.text + ' The sky turned leaden.');
  const baseline = analyze(p, 'L').notes.filter((n) => !families.has(n.conceptId));
  assert.equal(baseline.length, 4);
  for (const mode of ['full', 'verbs'] as const) {
    const runs = (['M', 'DM'] as const).map((method) => createRunner(dictionary, method, mode)(p, true));
    for (const run of runs)
      assert.deepEqual(
        run.notes.filter((n) => !families.has(n.conceptId)),
        baseline,
      );
    const [m, dm] = runs.map((run) => run.notes.filter((n) => n.conceptId === 'turn-change'));
    assert.deepEqual(m, dm);
    assert.equal(m.length, mode === 'full' ? 1 : 0);
  }
});

test('fail on absent supplement or shifted, swapped or missing tokens before applying any evidence', () => {
  for (const method of methods) {
    assert.throws(() => createRunner(undefined, method, 'full'));
    const run = createRunner(dictionary, method, 'full');
    const p = passage('They used to quibble.');
    p.tokens[0][1].start++;
    assert.throws(() => run(p), /alignment/);
    p.tokens[0][1].start--;
    p.tokens[0][1].word = 'work';
    assert.throws(() => run(p), /alignment/);
    p.tokens = [];
    assert.throws(() => run(p), /alignment/);
  }
});
