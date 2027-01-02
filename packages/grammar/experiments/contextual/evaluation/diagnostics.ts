import { location } from '../../shared/evaluation.ts';
import { score } from '../../../scripts/score.ts';
import { reviewKey, type Arm, type Item, type Label, type Prediction, type Trace, type Traces } from './protocol.ts';
import type { Decisions } from './review.ts';

const intersects = (a: Label, b: Label) =>
  a.conceptId === b.conceptId && a.spans.some((x) => b.spans.some((y) => x.start < y.end && y.start < x.end));

// Exact matches are consumed first. Reassign an earlier overlap if another matching
// is needed to avoid attributing two boundary errors to one prediction.
export function boundaries(missing: Label[], extra: Label[]) {
  const matched = new Map<number, number>();
  function assign(i: number, seen: Set<number>): boolean {
    for (const [j, predicted] of extra.entries()) {
      if (seen.has(j) || !intersects(missing[i], predicted)) continue;
      seen.add(j);
      const previous = matched.get(j);
      if (previous === undefined || assign(previous, seen)) {
        matched.set(j, i);
        return true;
      }
    }
    return false;
  }
  for (let i = 0; i < missing.length; i++) assign(i, new Set());
  return new Set(matched.values());
}

type Observation = { answer: Label; prediction: Label; ok: boolean };
function locate(expected: Label[], notes: (Label & { ok: boolean })[], traces?: Trace[]) {
  const shared: Observation[] = [];
  const missing: Label[] = [];
  // A correct note always wins over a rejected duplicate with the same spans.
  for (const answer of expected) {
    const exact = notes.filter((n) => location(n) === location(answer));
    const prediction = exact.find((n) => n.ok) ?? exact[0];
    if (prediction) shared.push({ answer, prediction, ok: prediction.ok });
    else missing.push(answer);
  }
  const extra = notes.filter((n) => !shared.some((x) => x.prediction === n));
  const duplicate = extra.filter((n) => expected.some((x) => location(x) === location(n)));
  const overlap = boundaries(
    missing,
    extra.filter((n) => !duplicate.includes(n)),
  );
  const unexplained = missing.filter((_, i) => !overlap.has(i));
  const noCandidate = traces
    ? unexplained.filter((n) => !traces.some((t) => intersects(n, { conceptId: t.conceptId, spans: [t.trigger] })))
        .length
    : null;
  return {
    shared,
    diagnosis: {
      boundary: overlap.size,
      duplicate: duplicate.length,
      unsupported: extra.length - duplicate.length - overlap.size,
      noCandidate,
      rejectedCandidate: noCandidate === null ? null : unexplained.length - noCandidate,
      untracedMiss: noCandidate === null ? unexplained.length : 0,
      abstained: traces?.filter((t) => t.sense === null).length ?? null,
      explanation: shared.filter((x) => !x.ok).length,
    },
  };
}

export function analyze(rows: Item[], predictions: Prediction[], arm: Arm, decisions?: Decisions, traces?: Traces[]) {
  const rejections: NonNullable<Parameters<typeof score>[1]> = [];
  const reversed = predictions.map((p, i) =>
    p[arm].filter((n, index) => {
      const review = decisions?.[reviewKey(rows[i].text, n)];
      if (!review || review.verdict === 'ok') return false;
      rejections.push({ id: p.id, index, reason: review.reason });
      return review.verdict === 'reversed';
    }),
  );
  let next = 0;
  const { total, byConcept, cases } = score(rows, rejections, () => predictions[next++][arm]);
  const details = cases.map(({ id, predictions: notes, missing, expected }, i) => {
    const tp = notes.filter((n) => n.ok).length;
    const trace = arm === 'R' || arm === 'S' ? traces?.[i][arm] : undefined;
    return {
      id,
      tp,
      fp: notes.length - tp,
      fn: missing.length,
      notes,
      reversed: reversed[i],
      ...locate(expected, notes, trace),
    };
  });
  const sum = (field: keyof Detail['diagnosis']) => details.reduce((n, d) => n + (d.diagnosis[field] ?? 0), 0);
  const traced = details[0].diagnosis.abstained !== null;
  const diagnostics = {
    boundary: sum('boundary'),
    duplicate: sum('duplicate'),
    unsupported: sum('unsupported'),
    noCandidate: traced ? sum('noCandidate') : null,
    rejectedCandidate: traced ? sum('rejectedCandidate') : null,
    abstained: traced ? sum('abstained') : null,
    untracedMiss: sum('untracedMiss'),
    explanation: decisions ? sum('explanation') : null,
  };
  const groups = Object.fromEntries(
    Object.entries(byConcept).map(([id, g]) => [
      id,
      {
        ...g,
        reversed: decisions ? reversed.flat().filter((n) => n.conceptId === id).length : null,
      },
    ]),
  );
  const events = arm === 'C' || arm === 'S' ? predictions.flatMap((p) => p.fallback?.[arm]?.split(',') ?? []) : [];
  const reasons = Object.fromEntries(
    [...new Set(events)].map((reason) => [reason, events.filter((v) => v === reason).length]),
  );
  const summary = {
    ...total,
    byConcept: groups,
    diagnostics,
    empty: details.filter((d) => !d.notes.length).length,
    reversed: decisions ? reversed.flat().length : null,
    fallback: { events: events.length, reasons },
  };
  return { summary, details };
}
type Detail = {
  id: string;
  notes: (Label & { ok: boolean })[];
  reversed: Label[];
  shared: Observation[];
  diagnosis: ReturnType<typeof locate>['diagnosis'];
};

function diff(a: Label[], b: Label[]) {
  const remaining = b.map(location);
  return a.map(location).filter((k) => {
    const idx = remaining.indexOf(k);
    if (idx === -1) return true;
    remaining.splice(idx, 1);
    return false;
  });
}

export function change(after: Detail, before: Detail) {
  const correct = (d: Detail) => d.notes.filter((n) => n.ok);
  const incorrect = (d: Detail) => d.notes.filter((n) => !n.ok);
  const common = before.shared.flatMap((b) => {
    const a = after.shared.find((a) => a.answer === b.answer);
    return a ? [{ before: b.ok, after: a.ok }] : [];
  });
  const fixed = common.filter((x) => !x.before && x.after).length;
  const regressed = common.filter((x) => x.before && !x.after).length;
  const lost = diff(correct(before), correct(after));
  const gained = diff(correct(after), correct(before));
  const removed = diff(incorrect(before), incorrect(after));
  const introduced = diff(incorrect(after), incorrect(before));
  return {
    id: before.id,
    lost,
    gained,
    removed,
    introduced,
    hidden: diff(before.notes, after.notes).length,
    newReversals: diff(after.reversed, before.reversed).length,
    shared: { n: common.length, fixed, regressed, net: fixed - regressed },
  };
}

export function transitions(changes: ReturnType<typeof change>[], reviewed: boolean) {
  const count = (key: 'lost' | 'gained' | 'removed' | 'introduced') => changes.reduce((n, r) => n + r[key].length, 0);
  const n = changes.reduce((n, r) => n + r.shared.n, 0);
  const fixed = changes.reduce((n, r) => n + r.shared.fixed, 0);
  const regressed = changes.reduce((n, r) => n + r.shared.regressed, 0);
  return {
    lost: count('lost'),
    gained: count('gained'),
    removed: count('removed'),
    introduced: count('introduced'),
    newReversals: reviewed ? changes.reduce((n, r) => n + r.newReversals, 0) : null,
    intersection: n,
    meaning: reviewed
      ? {
          fixed,
          regressed,
          unchanged: n - fixed - regressed,
          netRate: n ? (fixed - regressed) / n : null,
          hiddenWrong: changes.reduce((n, r) => n + r.hidden, 0) - (count('lost') - regressed),
          hiddenCorrect: count('lost') - regressed,
        }
      : null,
    rows: changes
      .filter((r) => r.lost.length + r.gained.length + r.removed.length + r.introduced.length + r.newReversals)
      .map(({ id, lost, gained, removed, introduced }) => ({ id, lost, gained, removed, introduced })),
  };
}
