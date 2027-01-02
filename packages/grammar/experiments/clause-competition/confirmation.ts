import { resolve } from 'node:path';
import { protocolDigest, sha } from '../clause/integrity.ts';
import type { Review } from './evaluation/review.ts';
import type { Item, Prediction, TraceRow } from './evaluation/protocol.ts';

export const digest = (data: unknown) => sha(JSON.stringify(data));
export const protocol = () => protocolDigest(resolve(import.meta.dirname, 'protocol.sha256'));
export type Evidence = {
  kind: 'competition-confirmation';
  inputsSha256: string;
  answersSha256: string;
  annotationsSha256: string;
  provenanceSha256: string;
  protocolSha256: string;
  predictionsSha256: string;
  tracesSha256: string;
  reviewSha256: string;
  prelocked: boolean;
  independentLabels: boolean;
  labelsAdjudicated: boolean;
  sourcesVerified: boolean;
  independentReviews: boolean;
  omissionsVerified: boolean;
};
export function confirmed(
  rows: Item[],
  predictions: Prediction[],
  review: Review,
  traces: TraceRow[],
  proof?: Evidence,
) {
  return (
    !!proof &&
    proof.kind === 'competition-confirmation' &&
    proof.prelocked === true &&
    proof.independentLabels === true &&
    proof.labelsAdjudicated === true &&
    proof.sourcesVerified === true &&
    proof.independentReviews === true &&
    proof.omissionsVerified === true &&
    [proof.provenanceSha256, proof.annotationsSha256].every((h) => typeof h === 'string' && /^[\da-f]{64}$/.test(h)) &&
    proof.inputsSha256 === digest(rows.map(({ id, text }) => ({ id, text }))) &&
    proof.answersSha256 === digest(rows) &&
    proof.predictionsSha256 === digest(predictions) &&
    proof.tracesSha256 === digest(traces) &&
    proof.reviewSha256 === digest(review) &&
    rows.every(
      (r) =>
        (!r.domain || !!r.source?.trim()) &&
        Array.isArray(r.lexical) &&
        r.expected.every((n) => n.trigger && n.sense?.trim() && n.required?.trim() && n.avoid?.trim()),
    ) &&
    ['purpose', 'present-perfect'].every((target) =>
      ['short', 'embedded'].every((length) => rows.some((r) => r.target === target && r.lengthClass === length)),
    ) &&
    proof.protocolSha256 === protocol()
  );
}
