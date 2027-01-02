import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { score, validate } from '../../scripts/score.ts';
import type { Note } from '../../src/index.ts';
import development from '../../tests/development.json';
import cases from '../../evaluation/cases.json';
import passages from '../../evaluation/passages.json';
import { analyze } from './engine/index.ts';
import probes from './engine/probes.json';
import { infer } from './infer.ts';

const read = (root: string, path: string) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));

// The answer key remains local. Exclude old annotations, labels and all other metadata at the boundary.
export async function regression(root = resolve(import.meta.dirname, '../../../../.tmp/grammar-pattern')) {
  const old: unknown = read(root, 'answers.json');
  validate(old);
  const sets = {
    development,
    cases,
    passages,
    patternCases: old.filter((r) => r.target),
    patternPassages: old.filter((r) => !r.target),
  };
  const input = [...Object.values(sets).flat(), ...probes].map(({ id, text }) => ({ id, text }));
  assert.equal(input.length - probes.length, 970);
  assert.equal(probes.length, 59);
  const results = new Map<string, Record<string, Note[]>>();
  const predictions = await infer(input, undefined, (p, parsed, row) => {
    const result: Record<string, Note[]> = { A: row.A, C: row.C };
    for (const arm of ['R', 'S'] as const) {
      const annotations = arm === 'S' ? parsed : undefined;
      for (const stage of ['sense', 'span', 'explain'] as const) {
        const current = analyze(p, annotations, { stage, trace: true });
        if (arm === 'R') assert.deepEqual(analyze(p, parsed, { stage, signals: false, trace: true }), current, p.id);
        if (stage === 'explain') assert.deepEqual(current.notes, row[arm], p.id);
        result[stage === 'explain' ? arm : arm + '.' + stage] = current.notes;
      }
    }
    results.set(p.id, result);
  });
  const reports = Object.entries(sets).map(([name, rows]) => {
    const totals = Object.keys(results.get(rows[0].id)!).map((variant) => {
      let j = 0,
        changed = 0;
      const report = score(rows, [], () => {
        const run = results.get(rows[j++].id)!;
        const notes = run[variant];
        if (variant === 'R' || variant === 'S') {
          const previous = run[variant + '.span'];
          assert.deepEqual(
            previous.map(({ conceptId, spans }) => ({ conceptId, spans })),
            notes.map(({ conceptId, spans }) => ({ conceptId, spans })),
          );
          changed += notes.filter((n, k) => n.explanation !== previous[k].explanation).length;
        }
        return notes;
      });
      return { variant, ...report.total, ...(changed ? { explanationsChanged: changed } : {}) };
    });
    return { name, rows: rows.length, totals };
  });
  return {
    signalOffParity: results.size,
    fallbacks: predictions.filter((p) => p.fallback).map(({ id, fallback }) => ({ id, fallback })),
    reports,
    probes: probes.map(({ id }) => ({ id, R: results.get(id)!.R, S: results.get(id)!.S })),
  };
}
if (import.meta.main) console.log(JSON.stringify(await regression(process.argv[2]), null, 2));
