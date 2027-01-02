import assert from 'node:assert/strict';
import development from '../../tests/development.json';
import cases from '../../evaluation/cases.json';
import passages from '../../evaluation/passages.json';
import contextualProbes from '../contextual/engine/probes.json';
import clauseProbes from '../clause/probes.json';
import probes from '../clause-competition/probes.ts';
import { validateInput, type Input } from '../shared/passage.ts';
import { contextualManifest, patternManifest, verifiedJson } from '../clause-competition/history.ts';
import { infer, type Prediction as OldPrediction } from '../clause-competition/infer.ts';
import { check, type Item } from '../clause-competition/evaluation/protocol.ts';

const inputs = (rows: Input[]) => rows.map(({ id, text }) => ({ id, text }));

export function loadCorpus() {
  const historical = (file: string) => verifiedJson<typeof cases>('.tmp/grammar-pattern', patternManifest, file);
  const rows = verifiedJson<Item[]>('.tmp/grammar-contextual', contextualManifest, 'answers.json');
  const source = verifiedJson<Input[]>('.tmp/grammar-contextual', contextualManifest, 'inputs.json');
  assert.deepEqual(inputs(rows), source, 'Parity failed: main inputs');
  const reference = verifiedJson<OldPrediction[]>('.tmp/grammar-competition', 'development.sha256', 'predictions.json');
  check(rows, reference);
  assert.deepEqual(infer(source), reference, 'Parity failed: locked A/R/L/D/M/DM');
  const sets = {
    development,
    cases,
    passages,
    patternCases: historical('cases.json'),
    patternPassages: historical('passages.json'),
    contextualCases: rows.filter((r) => r.target),
    contextualPassages: rows.filter((r) => r.domain),
  };
  assert.deepEqual(
    Object.values(sets).map((s) => s.length),
    [160, 240, 30, 480, 60, 480, 180],
    'Parity failed: labelled sets',
  );
  const diagnostic = [...contextualProbes, ...clauseProbes, ...probes];
  assert.equal(diagnostic.length, 217);
  const all = inputs([...Object.values(sets).flat(), ...diagnostic]);
  validateInput(all);
  return { sets, all, rows, source, reference };
}
