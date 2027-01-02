import { score } from '../../scripts/score.ts';
import development from '../../tests/development.json';
import cases from '../../evaluation/cases.json';
import passages from '../../evaluation/passages.json';
import { infer } from './infer.ts';

export async function regression() {
  const predictions = await infer(
    [...development, ...cases, ...passages].map(({ id, text }) => ({ id, text })),
    true,
  );
  const byId = new Map(predictions.map((p) => [p.id, p]));
  return Object.entries({ development, cases, passages }).map(([name, rows]) => {
    const totals = [];
    const changes = [];
    for (const variant of ['A', 'B', 'C'] as const) {
      let index = 0;
      const report = score(rows, [], () => byId.get(rows[index++].id)![variant]);
      totals.push({ variant, ...report.total });
      const previous = variant === 'C' ? 'B' : 'A';
      for (const { id, text, predictions, missing } of report.cases) {
        const p = byId.get(id)!;
        if (JSON.stringify(p[variant]) === JSON.stringify(p[previous])) continue;
        changes.push({
          id,
          variant,
          text,
          notes: p[variant].map((n) => n.conceptId + ' ' + n.spans.map((s) => text.slice(s.start, s.end)).join(' … ')),
          fp: predictions.filter((n) => !n.ok).length,
          fn: missing.length,
        });
      }
    }
    return { name, totals, changes, fallbacks: rows.filter((row) => byId.get(row.id)?.fallback).map((row) => row.id) };
  });
}
if (import.meta.main) console.log(JSON.stringify(await regression(), null, 2));
