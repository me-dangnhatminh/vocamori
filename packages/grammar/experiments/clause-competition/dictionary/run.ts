import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { score } from '../../../scripts/score.ts';
import type { Note } from '../../../src/index.ts';
import development from '../../../tests/development.json';
import cases from '../../../evaluation/cases.json';
import passages from '../../../evaluation/passages.json';
import contextualProbes from '../../contextual/engine/probes.json';
import clauseProbes from '../../clause/probes.json';
import probes from '../probes.ts';
import { validateInput } from '../../pattern/infer.ts';
import { prepare, type Input } from '../../pattern/model.ts';
import { contextualManifest, patternManifest, verifiedJson } from '../history.ts';
import { infer, type Prediction as OldPrediction } from '../infer.ts';
import { check, domains, type Item } from '../evaluation/protocol.ts';
import { protocol, digest } from '../confirmation.ts';
import { families } from '../engine/candidates.ts';
import { createRunner, type TokenTrace } from './infer.ts';
import { inspectChanges } from './ablation.ts';
import { loadIndex, digest as sha } from './lookup.ts';
import { configs, configurations, evaluate, methods, type Prediction } from './report.ts';

const inputs = (rows: Input[]) => rows.map(({ id, text }) => ({ id, text }));
const outside = (n: Note) => !families.has(n.conceptId);
const turn = (n: Note) => n.conceptId === 'turn-change';
const same = (a: unknown, b: unknown, id: string) => assert.deepEqual(a, b, 'Parity failed: ' + id);

function corpus() {
  const historical = (file: string) => verifiedJson<typeof cases>('.tmp/grammar-pattern', patternManifest, file);
  const rows = verifiedJson<Item[]>('.tmp/grammar-contextual', contextualManifest, 'answers.json');
  const source = verifiedJson<Input[]>('.tmp/grammar-contextual', contextualManifest, 'inputs.json');
  same(inputs(rows), source, 'main inputs');
  const reference = verifiedJson<OldPrediction[]>('.tmp/grammar-competition', 'development.sha256', 'predictions.json');
  check(rows, reference);
  same(infer(source), reference, 'locked A/R/L/D/M/DM');
  const sets = {
    development,
    cases,
    passages,
    patternCases: historical('cases.json'),
    patternPassages: historical('passages.json'),
    contextualCases: rows.filter((r) => r.target),
    contextualPassages: rows.filter((r) => r.domain),
  };
  same(
    Object.values(sets).map((s) => s.length),
    [160, 240, 30, 480, 60, 480, 180],
    'labelled sets',
  );
  const diagnostic = [...contextualProbes, ...clauseProbes, ...probes];
  assert.equal(diagnostic.length, 217);
  const all = inputs([...Object.values(sets).flat(), ...diagnostic]);
  validateInput(all);
  return { sets, all, rows, reference };
}

function run(out: string) {
  const frozen = protocol();
  const { sets, all, rows, reference } = corpus();
  const index = loadIndex(join(out, 'index.json'));
  const byId = new Map<string, Prediction>();
  const files: Record<string, string> = {};
  function save(name: string, value: unknown, compress = false) {
    const json = JSON.stringify(value) + '\n';
    const bytes = compress ? gzipSync(json) : Buffer.from(json);
    writeFileSync(join(out, name), bytes);
    files[name] = sha(bytes);
  }
  const primary = new Set(rows.map((r) => r.id));
  assert.equal(primary.size, 660);
  const old = infer(all);
  const runners = configs.map((c) => ({
    ...c,
    run: createRunner(c.mode === 'base' ? undefined : index, c.method, c.mode),
  }));
  const coverage = configurations(() => ({ tokens: 0, matched: 0, eligible: 0, received: 0, ignored: 0, narrowed: 0 }));
  const traces = configurations(() => [] as unknown[]);
  for (const [i, input] of all.entries()) {
    const passage = prepare(input);
    const notes = configurations<Note[]>(() => []);
    const trace = primary.has(input.id);
    const observed = configurations<TokenTrace[]>(() => []);
    for (const { key, method, mode, run } of runners) {
      const output = run(passage, trace);
      notes[key] = output.notes;
      if (mode === 'base') same(output.notes, old[i][method], input.id + ' ' + key);
      if (method === 'M' || method === 'DM')
        same(output.notes.filter(outside), old[i].L.filter(outside), input.id + ' scope');
      if (!trace) continue;
      const { choices, tokens } = output;
      if (mode !== 'base') {
        observed[key] = tokens;
        assert.equal(tokens.length, passage.tokens.flat().length, 'Incomplete dictionary trace');
        const stats = coverage[key];
        for (const t of tokens) {
          stats.tokens++;
          if (t.groups.length) stats.matched++;
          if (t.eligible.length) stats.eligible++;
          if (t.received.length) stats.received++;
          if (t.ignored.length) stats.ignored++;
          if (t.narrowed) stats.narrowed++;
        }
      }
      if (mode !== 'base' || method === 'DM') traces[key].push({ id: input.id, choices, tokens });
    }
    if (trace) {
      for (const m of methods) {
        same(
          observed[`${m}+`].map((t) => t.eligible),
          observed['A+'].map((t) => t.eligible),
          input.id + ' eligible',
        );
        same(
          observed[`${m}:VB`].map((t) => t.received),
          observed['A+'].map((t) => t.received),
          input.id + ' verbs',
        );
      }
      for (const tail of ['+', ':VB'] as const)
        same(observed[`M${tail}`], observed[`DM${tail}`], input.id + ' shared evidence');
    }
    same(notes['A+'], notes['A:VB'], input.id + ' Pattern');
    for (const tail of ['+', ':VB'] as const)
      same(notes[`M${tail}`].filter(turn), notes[`DM${tail}`].filter(turn), input.id + ' turn');
    byId.set(input.id, { id: input.id, notes });
  }
  // Repeat with the opposite traversal and no traces, including all old probes.
  for (const { run, key } of runners.reverse())
    for (const input of all)
      same(run(prepare(input)).notes, byId.get(input.id)!.notes[key], input.id + ' ' + key + ' no trace');
  for (const { key } of configs)
    if (traces[key].length) save('trace-' + key.replace(':', '-') + '.json.gz', traces[key], true);
  const predictions = (items: Input[]) => items.map((row) => byId.get(row.id)!);
  const selected = predictions(rows);

  for (const [i, p] of selected.entries()) for (const m of methods) same(p.notes[m], reference[i][m], p.id + ' ' + m);
  save('predictions.json', selected);
  save('regression.json.gz', predictions(all), true);
  const regression = Object.fromEntries(
    Object.entries(sets).map(([name, items]) => [
      name,
      configurations((key) => {
        let i = 0;
        const { total, byConcept } = score(items, [], () => byId.get(items[i++].id)!.notes[key]);
        return { ...total, byConcept };
      }),
    ]),
  );
  const split = (items: Item[]) => evaluate(items, predictions(items));
  const result = {
    kind: 'development',
    decision: null,
    lexicalAccuracy: null,
    reviewed: false,
    frozen,
    inputsSha256: digest(all),
    indexSha256: index.sha256,
    labelled: 1630,
    unscored: 217,
    coverage,
    regression,
    cases: split(sets.contextualCases),
    passages: split(sets.contextualPassages),
    domains: Object.fromEntries(domains.map((domain) => [domain, split(rows.filter((r) => r.domain === domain))])),
  };
  save('result.json', result);
  save('ablation.json', inspectChanges(index, inputs(rows), selected));
  const checks = Object.entries(files)
    .map(([name, hash]) => hash + '  ' + name + '\n')
    .join('');
  for (const [name, hash] of Object.entries(files)) assert.equal(sha(readFileSync(join(out, name))), hash);
  writeFileSync(join(out, 'results.sha256'), checks);
  return {
    labelled: result.labelled,
    unscored: result.unscored,
    index: index.sha256,
    results: files['result.json'],
    decision: result.decision,
  };
}

if (import.meta.main) console.log(JSON.stringify(run(process.argv[2] ?? '.tmp/grammar-four')));
