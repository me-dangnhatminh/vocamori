import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyzeGrammar, concepts, normalize, version, type Note } from '../src/index.ts';
import { analyzeSourceText } from '../../dictionary/src/analysis.ts';
import { notes as coreNotes } from '../../dictionary/src/morphology-data.ts';

type Label = Pick<Note, 'conceptId' | 'spans'>;
type Row = { id: string; text: string; expected: Label[]; target?: string; domain?: string };
type Rejection = { id: string; index: number; reason: string };

export function validate(rows: unknown): asserts rows is Row[] {
  assert(Array.isArray(rows) && rows.length, 'Expected a nonempty case array');
  const ids = new Set<string>();
  for (const { id, text, expected, target } of rows) {
    assert(typeof id === 'string' && id.trim() && !ids.has(id), `Missing or duplicate case ID: ${id}`);
    ids.add(id);
    assert(typeof text === 'string' && normalize(text).length && normalize(text).length <= 2000, id);
    assert(target === undefined || concepts.includes(target), `Unknown target in ${id}`);
    assert(Array.isArray(expected), id);
    for (const { conceptId, spans } of expected) {
      assert(concepts.includes(conceptId) && Array.isArray(spans) && spans.length, id);
      let previous = 0;
      for (const { start, end } of spans) {
        assert(
          Number.isInteger(start) &&
            Number.isInteger(end) &&
            start >= previous &&
            start < end &&
            end <= normalize(text).length,
          `Invalid span in ${id}`,
        );
        previous = end;
      }
    }
  }
}
const counts = () => ({ tp: 0, fp: 0, fn: 0 });
const metrics = ({ tp, fp, fn }: ReturnType<typeof counts>) => ({
  tp,
  fp,
  fn,
  precision: tp + fp ? tp / (tp + fp) : null,
  recall: tp + fn ? tp / (tp + fn) : null,
});
function matches(a: Label, b: Label) {
  return (
    a.conceptId === b.conceptId &&
    a.spans.length === b.spans.length &&
    a.spans.every(({ start, end }, i) => start === b.spans[i].start && end === b.spans[i].end)
  );
}

export function score(rows: Row[], rejections: Rejection[] = [], detect = analyzeGrammar) {
  validate(rows);
  const total = counts();
  const groups = Object.fromEntries(
    concepts.map((id) => [id, { ...counts(), positive: 0, hits: 0, negative: 0, falseAlarms: 0 }]),
  );
  const rejected = new Map<string, string>();
  assert(Array.isArray(rejections));
  for (const { id, index, reason } of rejections) {
    const key = JSON.stringify([id, index]);
    assert(
      typeof reason === 'string' && reason.trim() && Number.isInteger(index) && !rejected.has(key),
      `Invalid rejection ${key}`,
    );
    rejected.set(key, reason);
  }
  const cases = rows.map(({ id, text, expected, target, domain }) => {
    const missing = [...expected];
    const notes = detect(text);
    const predictions = notes.map((note, index) => {
      const key = JSON.stringify([id, index]);
      const reason = rejected.get(key);
      rejected.delete(key);
      const found = missing.findIndex((label) => matches(note, label));
      const ok = !reason && found !== -1;
      if (ok) missing.splice(found, 1);
      const field = ok ? 'tp' : 'fp';
      groups[note.conceptId][field]++;
      total[field]++;
      return {
        ...note,
        index,
        ok,
        reason:
          reason ??
          (ok
            ? undefined
            : expected.some((label) => matches(note, label))
              ? 'duplicate'
              : expected.some((label) => label.conceptId === note.conceptId)
                ? 'span or extra occurrence'
                : 'unexpected concept'),
      };
    });
    for (const { conceptId } of missing) {
      groups[conceptId].fn++;
      total.fn++;
    }
    if (target) {
      const group = groups[target];
      const expectedTarget = expected.filter((label) => label.conceptId === target);
      if (expectedTarget.length) {
        group.positive++;
        if (!missing.some((label) => label.conceptId === target)) group.hits++;
      } else {
        group.negative++;
        if (notes.some((note) => note.conceptId === target)) group.falseAlarms++;
      }
    }
    return { id, target, domain, text: normalize(text), expected, predictions, missing };
  });
  assert(!rejected.size, `Rejection does not identify a prediction: ${[...rejected.keys()].join(',')}`);
  const byConcept = Object.fromEntries(Object.entries(groups).map(([id, g]) => [id, { ...g, ...metrics(g) }]));
  return { version, total: metrics(total), byConcept, cases };
}

// Old notes provide no locations. Compare target presence only for the four common families.
export function compareCore(rows: Row[]) {
  const families = ['existential', 'perfect', 'contrast', 'manner'] as const;
  const family = (id?: string) => (id?.startsWith('present-perfect') ? 'perfect' : id);
  return families
    .map((group) => {
      const core = counts(),
        poc = counts();
      const subset = rows.filter((row) => family(row.target) === group);
      for (const { text, expected } of subset) {
        const positive = expected.some((label) => family(label.conceptId) === group);
        const old = analyzeSourceText(normalize(text)).grammarPatterns.some(
          (note) => note.pattern === coreNotes[group].pattern,
        );
        const current = analyzeGrammar(text).some((note) => family(note.conceptId) === group);
        for (const [present, stats] of [
          [old, core],
          [current, poc],
        ] as const) {
          if (present) stats[positive ? 'tp' : 'fp']++;
          else if (positive) stats.fn++;
        }
      }
      return { group, rows: subset.length, core: metrics(core), poc: metrics(poc) };
    })
    .filter((group) => group.rows);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const path = args.find((arg) => !arg.startsWith('--')) ?? resolve(import.meta.dirname, '../tests/development.json');
  const input: unknown = JSON.parse(readFileSync(path, 'utf8'));
  validate(input);
  const review = args.find((arg) => arg.startsWith('--reject='))?.slice('--reject='.length);
  const report = score(input, review ? JSON.parse(readFileSync(review, 'utf8')) : []);
  const comparison = compareCore(input);
  if (args.includes('--json')) console.log(JSON.stringify({ ...report, comparison }, null, 2));
  else {
    console.log(
      `${input.length} cases · data v${version} · exact ID and spans${review ? ' with supplied rejections' : ' before semantic review'}`,
    );
    console.table({ ...report.byConcept, total: report.total });
    for (const { id, text, predictions, missing } of report.cases) {
      for (const note of predictions.filter((p) => !p.ok))
        console.log(id, 'FP', note.conceptId, note.reason, note.spans, text);
      for (const note of missing) console.log(id, 'FN', note.conceptId, note.spans, text);
    }
    if (comparison.length) {
      console.log('Shared families only, target presence per case');
      console.table(
        comparison.flatMap(({ group, rows, core, poc }) => [
          { group, rows, model: 'core', ...core },
          { group, rows, model: 'poc', ...poc },
        ]),
      );
    }
  }
}
