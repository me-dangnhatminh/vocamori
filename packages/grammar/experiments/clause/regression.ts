import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { score, validate } from '../../scripts/score.ts';
import type { Note } from '../../src/index.ts';
import development from '../../tests/development.json';
import cases from '../../evaluation/cases.json';
import passages from '../../evaluation/passages.json';
import previousProbes from '../contextual/engine/probes.json';
import additionalProbes from './probes.json';
import { methodNames, clauseVariants as variants } from '../shared/methods.ts';
import { infer } from './infer.ts';
import { analyze } from './engine/index.ts';

function readAnswers(path: string) {
  const answers: unknown = JSON.parse(readFileSync(resolve(path, 'answers.json'), 'utf8'));
  validate(answers);
  return answers;
}

const location = ({ conceptId, spans }: Note) => ({ conceptId, spans });
const unrelated = (n: Note) => !['purpose', 'present-perfect'].includes(n.conceptId);

async function regression(
  pattern = resolve(import.meta.dirname, '../../../../.tmp/grammar-pattern'),
  contextual = resolve(import.meta.dirname, '../../../../.tmp/grammar-contextual'),
) {
  const old = readAnswers(pattern);
  const recent = readAnswers(contextual);
  const sets = {
    development,
    cases,
    passages,
    patternCases: old.filter((r) => r.target),
    patternPassages: old.filter((r) => !r.target),
    contextualCases: recent.filter((r) => r.target),
    contextualPassages: recent.filter((r) => !r.target),
  };
  const training = Object.values(sets).flat();
  assert.deepEqual(
    Object.values(sets).map((s) => s.length),
    [160, 240, 30, 480, 60, 480, 180],
  );
  const probes = [...previousProbes, ...additionalProbes];
  const input = [...training, ...probes].map(({ id, text }) => ({ id, text }));
  const results = new Map<string, Record<string, Note[]>>();
  const predictions = await infer(input, undefined, (p, parsed, row) => {
    const result: Record<string, Note[]> = {};
    for (const code of variants) result[code] = row[code];
    for (const [code, base] of [
      ['L', 'R'],
      ['Y', 'S'],
    ] as const) {
      const annotations = code === 'Y' ? parsed : undefined;
      let senses;
      for (const stage of ['sense', 'span', 'explain'] as const) {
        const current = analyze(p, annotations, { stage, trace: true });
        if (code === 'L') assert.deepEqual(analyze(p, parsed, { stage, signals: false, trace: true }), current, p.id);
        const decisions = current.traces.map(({ conceptId, trigger, sense }) => ({ conceptId, trigger, sense }));
        if (stage === 'sense') senses = decisions;
        else assert.deepEqual(decisions, senses, 'Stage changed a reading: ' + p.id);
        if (stage === 'explain') {
          assert.deepEqual(current.notes, row[code], p.id);
          assert.deepEqual(current.notes.map(location), result[code + '.span'].map(location), p.id);
          assert.deepEqual(current.notes.filter(unrelated), row[base].filter(unrelated), p.id);
        } else result[code + '.' + stage] = current.notes;
      }
    }
    results.set(p.id, result);
  });
  const reports = Object.entries(sets).map(([name, rows]) => {
    const hits = new Map<string, Set<string>>();
    const totals = Object.keys(results.get(rows[0].id)!).map((variant) => {
      let j = 0,
        changed = 0;
      const report = score(rows, [], () => {
        const run = results.get(rows[j++].id)!;
        const notes = run[variant];
        if (variant === 'L' || variant === 'Y')
          changed += notes.filter((n, k) => n.explanation !== run[variant + '.span'][k].explanation).length;
        return notes;
      });
      const matched = new Set(
        report.cases.flatMap(({ id, predictions }) =>
          predictions
            .filter((n) => n.ok)
            .map((n) => JSON.stringify([id, n.conceptId, n.spans.map((s) => [s.start, s.end])])),
        ),
      );
      assert.equal(matched.size, report.total.tp);
      hits.set(variant, matched);
      const { purpose, 'present-perfect': perfect } = report.byConcept;
      return { variant, ...report.total, purpose, perfect, ...(changed ? { explanationsChanged: changed } : {}) };
    });
    const transitions = [
      ['R', 'L'],
      ['S', 'Y'],
    ].flatMap(([base, method]) => {
      const sequence = [base, method + '.sense', method + '.span', method];
      return sequence.slice(1).map((to, i) => {
        const from = sequence[i],
          before = hits.get(from)!,
          after = hits.get(to)!;
        const gained = [...after].filter((key) => !before.has(key)),
          lost = [...before].filter((key) => !after.has(key));
        return { from, to, gained, lost };
      });
    });
    return { name, rows: rows.length, totals, transitions };
  });
  return {
    methods: methodNames(variants),
    kind: 'development',
    labelled: training.length,
    uniqueTexts: new Set(input.map((r) => r.text)).size,
    signalOffParity: results.size,
    fallbacks: predictions.filter((p) => p.fallback).map(({ id, fallback }) => ({ id, fallback })),
    reports,
    probes: probes.map(({ id }) => {
      const { R, S, L, Y } = results.get(id)!;
      return { id, R, S, L, Y };
    }),
  };
}
if (import.meta.main) console.log(JSON.stringify(await regression(process.argv[2], process.argv[3]), null, 2));
