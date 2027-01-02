import assert from 'node:assert/strict';
import type { Note } from '../../src/index.ts';
import { prepare, type Input } from '../shared/passage.ts';
import { infer } from '../clause-competition/infer.ts';
import type { Choice } from '../clause-competition/engine/types.ts';
import { families } from '../clause-competition/engine/candidates.ts';
import { configs, configurations, methods, supplements, type Key, type Prediction } from './config.ts';
import { createRunner, type TokenTrace } from './infer.ts';
import type { Lexicon } from './lookup.ts';

type Trace = { id: string; choices: Choice[]; tokens: TokenTrace[] };
const outside = (n: Note) => !families.has(n.conceptId);
const turn = (n: Note) => n.conceptId === 'turn-change';
const same = (a: unknown, b: unknown, id: string) => assert.deepEqual(a, b, 'Parity failed: ' + id);

function checkEvidence(id: string, observed: Record<Key, TokenTrace[]>) {
  for (const m of methods) {
    same(
      observed[`${m}+`].map((t) => t.eligible),
      observed['A+'].map((t) => t.eligible),
      id + ' eligible',
    );
    same(
      observed[`${m}:VB`].map((t) => t.received),
      observed['A+'].map((t) => t.received),
      id + ' verbs',
    );
  }
  for (const tail of supplements) same(observed[`M${tail}`], observed[`DM${tail}`], id + ' shared evidence');
}

export function predict(all: Input[], source: Input[], index: Lexicon) {
  const byId = new Map<string, Prediction>();
  const primary = new Set(source.map((r) => r.id));
  assert.equal(primary.size, 660);
  const old = infer(all);
  const runners = configs.map((c) => ({
    ...c,
    run: createRunner(c.mode === 'base' ? undefined : index, c.method, c.mode),
  }));
  const coverage = configurations(() => ({ tokens: 0, matched: 0, eligible: 0, received: 0, ignored: 0, narrowed: 0 }));
  const traces = configurations<Trace[]>(() => []);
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
    if (trace) checkEvidence(input.id, observed);
    same(notes['A+'], notes['A:VB'], input.id + ' Pattern');
    for (const tail of supplements)
      same(notes[`M${tail}`].filter(turn), notes[`DM${tail}`].filter(turn), input.id + ' turn');
    byId.set(input.id, { id: input.id, notes });
  }
  // Repeat with the opposite traversal and no traces, including all old probes.
  for (const { run, key } of runners.reverse())
    for (const input of all)
      same(run(prepare(input)).notes, byId.get(input.id)!.notes[key], input.id + ' ' + key + ' no trace');
  return { byId, coverage, traces };
}
