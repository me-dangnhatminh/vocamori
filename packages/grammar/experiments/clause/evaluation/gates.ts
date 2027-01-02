import { createHash } from 'node:crypto';
import { protocolDigest } from '../integrity.ts';
import { methods } from '../../shared/methods.ts';
import { focus, type Item, type Prediction } from './protocol.ts';
import type { Sets } from './report.ts';

export type Evidence = {
  kind: 'confirmation';
  annotationsSha256: string;
  inputsSha256: string;
  answersSha256: string;
  predictionsSha256: string;
  protocolSha256: string;
  provenanceSha256: string;
  independentLabels: boolean;
  labelsAdjudicated: boolean;
  sourcesVerified: boolean;
  prelocked: boolean;
  independentReviews: boolean;
  omissionsVerified: boolean;
};
const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

export function confirmed(rows: Item[], predictions: Prediction[], proof?: Evidence) {
  if (!proof || proof.kind !== 'confirmation') return false;
  return (
    proof.independentLabels === true &&
    proof.labelsAdjudicated === true &&
    proof.sourcesVerified === true &&
    proof.prelocked === true &&
    proof.independentReviews === true &&
    proof.omissionsVerified === true &&
    [proof.provenanceSha256, proof.annotationsSha256].every((s) => typeof s === 'string' && /^[\da-f]{64}$/.test(s)) &&
    proof.inputsSha256 === digest(JSON.stringify(rows.map(({ id, text }) => ({ id, text })))) &&
    proof.answersSha256 === digest(JSON.stringify(rows)) &&
    proof.predictionsSha256 === digest(JSON.stringify(predictions)) &&
    rows.every(
      (r) =>
        (!r.domain || !!r.source?.trim()) &&
        r.expected.every((n) => n.trigger && n.sense?.trim() && n.required?.trim() && n.avoid?.trim()),
    ) &&
    focus.every((target) =>
      ['short', 'embedded'].every((size) => rows.some((r) => r.target === target && r.lengthClass === size)),
    ) &&
    proof.protocolSha256 === protocolDigest()
  );
}

const meets = (value: number | null, min: number) => value !== null && value >= min - 1e-12;
export function gates({ cases, passages }: Sets) {
  const sets = [cases, passages];
  function eligible(arm: 'L' | 'Y') {
    return (
      sets.every(({ results }) => {
        const r = results[arm];
        return (
          meets(r.precision, 0.95) &&
          meets(r.recall, 0.7) &&
          r.reversed === 0 &&
          results.A.recall !== null &&
          meets(r.recall, results.A.recall - 0.02)
        );
      }) &&
      Object.values(cases.results[arm].byConcept).every(
        (g) => g.positive === 20 && g.negative === 20 && g.hits >= 14 && !g.falseAlarms,
      )
    );
  }
  function gain(key: string) {
    const natural = passages.paired[key];
    function improves(metric: 'precision' | 'recall', minimum: number) {
      const other = metric === 'precision' ? 'recall' : 'precision';
      return (
        meets(natural.delta[metric], minimum) &&
        (natural.ci95[metric].low ?? 0) > 0 &&
        sets.every((s) => meets(s.paired[key].delta[other], -0.02))
      );
    }
    return improves('precision', 0.02) || improves('recall', 0.05);
  }
  const L = eligible('L'),
    Y = eligible('Y');
  const gains = Object.fromEntries(Object.keys(passages.paired).map((k) => [k, gain(k)]));
  const insufficient = focus.filter((id) => !passages.focus[id].sufficient);
  const chooseL = L && gains['L-A'] && gains['L-R'];
  const chooseY = Y && gains['Y-C'] && gains['Y-S'] && gains['Y-L'] && (chooseL || gains['Y-A']);
  const hypotheses = Object.fromEntries(
    focus.map((id) => {
      const { sufficient, paired } = passages.focus[id];
      const metric = id === 'purpose' ? 'recall' : 'precision';
      const other = metric === 'precision' ? 'recall' : 'precision';
      return [
        id,
        Object.fromEntries(
          ['L-R', 'Y-S'].map((key) => {
            const { delta, ci95 } = paired[key];
            const low = ci95[metric].low;
            return [
              key,
              !sufficient || low === null || delta[other] === null ? null : low > 0 && meets(delta[other], -0.02),
            ];
          }),
        ),
      ];
    }),
  );
  return {
    eligible: { L, Y },
    gain: gains,
    hypotheses,
    meaningImproved: Object.fromEntries(
      Object.entries(passages.paired).map(([key, d]) => {
        const low = d.ci95.meaning?.low;
        return [key, low == null ? null : low > 0];
      }),
    ),
    insufficient,
    selected: insufficient.length ? null : chooseY ? methods.Y : chooseL ? methods.L : null,
  };
}
