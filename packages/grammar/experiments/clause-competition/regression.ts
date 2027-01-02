import assert from 'node:assert/strict';
import { patternManifest, contextualManifest, verifiedJson } from './history.ts';
import { analyzeGrammar } from '../../src/index.ts';
import { analyze as contextualBaseline } from '../contextual/engine/index.ts';
import type { Prediction as Historical } from '../clause/infer.ts';
import { score, validate } from '../../scripts/score.ts';
import type { Note } from '../../src/index.ts';
import development from '../../tests/development.json';
import cases from '../../evaluation/cases.json';
import passages from '../../evaluation/passages.json';
import contextualProbes from '../contextual/engine/probes.json';
import clauseProbes from '../clause/probes.json';
import probes from './probes.ts';
import { infer, type TraceRow } from './infer.ts';
import { focus, methods, variants } from './methods.ts';
import { prepare } from '../pattern/model.ts';
import { analyze as baseline } from '../clause/engine/index.ts';

const unaffected = (n: Note) => !(focus as readonly string[]).includes(n.conceptId) && n.conceptId !== 'turn-change';
const turn = (n: Note) => n.conceptId === 'turn-change';
export function regression(
  pattern = '.tmp/grammar-pattern',
  contextual = '.tmp/grammar-contextual',
  clause = '.tmp/grammar-clause',
) {
  const old: unknown = ['cases.json', 'passages.json'].flatMap((name) =>
    verifiedJson<unknown[]>(pattern, patternManifest, name),
  );
  const recent: unknown = verifiedJson(contextual, contextualManifest, 'answers.json');
  const locked = verifiedJson<Historical[]>(clause, '../clause/development.sha256', 'predictions.json');
  validate(old);
  validate(recent);
  assert.deepEqual(
    locked.map((r) => r.id),
    recent.map((r) => r.id),
  );
  const sets = {
    development,
    cases,
    passages,
    patternCases: old.filter((r) => r.target),
    patternPassages: old.filter((r) => !r.target),
    contextualCases: recent.filter((r) => r.target),
    contextualPassages: recent.filter((r) => !r.target),
  };
  assert.deepEqual(
    Object.values(sets).map((s) => s.length),
    [160, 240, 30, 480, 60, 480, 180],
  );
  const training = Object.values(sets).flat();
  const diagnostic = [...contextualProbes, ...clauseProbes, ...probes];
  const inputs = [...training, ...diagnostic].map(({ id, text }) => ({ id, text }));
  const traces: TraceRow[] = [];
  const predictions = infer(inputs, traces);
  assert.deepEqual(predictions, infer(inputs), 'Saving decisions changed predictions');
  const byId = new Map(
    predictions.map((p, i) => {
      const input = prepare(inputs[i]);
      assert.deepEqual(p.A, analyzeGrammar(input.text), p.id);
      assert.deepEqual(p.R, contextualBaseline(input).notes, p.id);
      assert.deepEqual(p.L, baseline(input).notes, p.id);
      for (const code of ['D', 'M', 'DM'] as const)
        assert.deepEqual(p[code].filter(unaffected), p.L.filter(unaffected), p.id);
      assert.deepEqual(p.D.filter(turn), p.L.filter(turn), p.id);
      assert.deepEqual(p.DM.filter(turn), p.M.filter(turn), p.id);
      return [p.id, p] as const;
    }),
  );
  for (const row of locked)
    for (const method of ['A', 'R', 'L'] as const)
      assert.deepEqual(byId.get(row.id)![method], row[method], row.id + ' ' + method);
  const reports = Object.entries(sets).map(([name, rows]) => {
    const totals = variants.map((variant) => {
      let i = 0;
      const result = score(rows, [], () => byId.get(rows[i++].id)![variant]);
      return { variant, ...result.total, byConcept: result.byConcept };
    });
    return { name, rows: rows.length, totals };
  });
  return {
    kind: 'development',
    methods,
    labelled: training.length,
    legacyProbes: contextualProbes.length + clauseProbes.length,
    newProbes: probes.length,
    parity: byId.size,
    uniqueTexts: new Set(inputs.map((x) => x.text)).size,
    reports,
    probes: diagnostic.map(({ id }) => byId.get(id)),
  };
}
if (import.meta.main)
  console.log(JSON.stringify(regression(process.argv[2], process.argv[3], process.argv[4]), null, 2));
