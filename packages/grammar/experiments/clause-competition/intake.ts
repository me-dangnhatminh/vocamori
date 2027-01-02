import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validate } from '../../scripts/score.ts';
import { families } from './engine/candidates.ts';
import { byTrigger } from '../contextual/engine/context.ts';
import development from '../../tests/development.json';
import cases from '../../evaluation/cases.json';
import passages from '../../evaluation/passages.json';
import contextualProbes from '../contextual/engine/probes.json';
import clauseProbes from '../clause/probes.json';
import probes from './probes.ts';
import { adjudicate, checkSources, overlaps } from '../clause/corpus.ts';
import { patternManifest, contextualManifest, verifiedJson } from './history.ts';
import { infer } from './infer.ts';
import { sha } from '../clause/integrity.ts';
import { auditLabels, labelTokens } from './corpus.ts';
import { digest, protocol, type Evidence } from './confirmation.ts';
import { blinded, check, sampleComplete, type Item, type Prediction, type TraceRow } from './evaluation/protocol.ts';
import { reconcile, type Review } from './evaluation/review.ts';

type Input = Pick<Item, 'id' | 'text'>;
type Raw = Omit<Item, 'expected' | 'exclude' | 'lexical'>;
type Sheet = Parameters<typeof adjudicate>[1];
type Decisions = Parameters<typeof adjudicate>[3];
type Lexical = Record<string, NonNullable<Item['lexical']>>;
type Provenance = {
  sources: Parameters<typeof checkSources>[1];
  similarityReview: Record<string, string>;
  independentLabels: boolean;
  labelsAdjudicated: boolean;
  sourcesVerified: boolean;
  guideAgreed: boolean;
  lexicalVerified: boolean;
};

export function lexicalLabels(rows: Item[], labels: Lexical) {
  assert.deepEqual(Object.keys(labels).sort(), rows.map((r) => r.id).sort(), 'Missing lexical labels');
  return rows.map((r) => {
    const lexical = labels[r.id];
    assert(Array.isArray(lexical));
    const { tokens, suffixes } = labelTokens(r.text);
    const seen = new Set<string>();
    for (const { target, pos, known, trigger, conceptId, inflected, alternatives } of lexical) {
      const key = conceptId + '/' + trigger.start;
      const anchor = tokens.concat(suffixes).find((t) => t.start === trigger.start && t.end === trigger.end);
      assert(
        !seen.has(key) &&
          families.has(conceptId) &&
          anchor &&
          byTrigger.get(anchor.word)?.some((rule) => rule.conceptId === conceptId),
        'Invalid or duplicate cue ' + r.id,
      );
      seen.add(key);
      assert(
        typeof pos === 'string' &&
          pos.trim() &&
          typeof known === 'boolean' &&
          typeof inflected === 'boolean' &&
          Array.isArray(alternatives) &&
          alternatives.length &&
          alternatives.every((a) => typeof a === 'string' && a.trim()) &&
          tokens.some((t) => t.start === target.start && t.end === target.end),
        'Invalid lexical target ' + r.id,
      );
    }
    // Include exclusions when a targeted negative contains the trigger.
    if (
      r.target &&
      families.has(r.target) &&
      tokens.concat(suffixes).some((t) => byTrigger.get(t.word)?.some((rule) => rule.conceptId === r.target))
    )
      assert(
        lexical.some((x) => x.conceptId === r.target),
        'Missing target lexical cue ' + r.id,
      );
    for (const n of r.expected)
      if (families.has(n.conceptId))
        assert(n.trigger && seen.has(n.conceptId + '/' + n.trigger.start), 'Missing positive lexical cue ' + r.id);
    return { ...r, lexical };
  });
}

export function admit(rows: Raw[], old: Input[], full = false) {
  assert(
    rows.every((r) => !('expected' in r || 'exclude' in r || 'lexical' in r)),
    'Separate input from labels',
  );
  validate(rows.map((r) => ({ ...r, expected: [] })));
  if (full) assert.equal(rows.length, 840, 'Expected 840 rows');
  const flags = overlaps(rows, old);
  const inputs = rows.map(({ id, text }) => ({ id, text }));
  const reading = inputs.toSorted((a, b) => sha(a.id).localeCompare(sha(b.id)));
  return { flags, reading, inputs };
}
export function receipt(lock: unknown, predictions: Prediction[], traces: TraceRow[]) {
  return { lockSha256: digest(lock), predictionsSha256: digest(predictions), tracesSha256: digest(traces) };
}
export function intake(
  action: string,
  root: string,
  pattern = '.tmp/grammar-pattern',
  contextual = '.tmp/grammar-contextual',
) {
  assert(
    root && ['audit', 'lock', 'run', 'confirm'].includes(action),
    'Expected audit|lock|run|confirm directory [pattern-directory contextual-directory]',
  );
  const file = (name: string) => resolve(root, name + '.json');
  const read = <T>(name: string): T => JSON.parse(readFileSync(file(name), 'utf8'));
  const write = (name: string, data: unknown) => writeFileSync(file(name), JSON.stringify(data) + '\n', { flag: 'wx' });
  if (action !== 'confirm')
    assert(!existsSync(file('predictions')) && !existsSync(file('traces')), 'Cannot lock after inference');
  // The runner only reads the sealed inputs and code lock. It must never
  // load either annotation sheet or the answers before storing predictions.
  if (action === 'run') {
    const lock = read<Evidence>('lock');
    const inputs = read<Input[]>('inputs');
    assert.equal(lock.kind, 'competition-confirmation');
    assert.equal(lock.prelocked, true);
    assert.equal(lock.protocolSha256, protocol());
    assert.equal(lock.inputsSha256, digest(inputs));
    assert.equal(inputs.length, 840);
    write('started', { lockSha256: digest(lock) });
    const traces: TraceRow[] = [];
    const predictions = infer(inputs, traces);
    write('predictions', predictions);
    write('traces', traces);
    write('receipt', receipt(lock, predictions, traces));
    return;
  }
  const old = [
    ...development,
    ...cases,
    ...passages,
    ...contextualProbes,
    ...clauseProbes,
    ...probes,
    ...verifiedJson<Input[]>(pattern, patternManifest, 'inputs.json'),
    ...verifiedJson<Input[]>(contextual, contextualManifest, 'inputs.json'),
  ];
  assert.equal(old.length, 1756 + probes.length);
  const items = read<Raw[]>('items');
  const { flags, reading, inputs } = admit(items, old, action !== 'audit');
  if (action === 'audit') {
    write('similarities', flags);
    write('reading', reading);
    return;
  }
  assert.deepEqual(read('reading'), reading, 'Changed reading file');
  assert.deepEqual(read('similarities'), flags, 'Changed overlap audit');
  const manifest = read<Provenance>('provenance');
  assert(
    [
      manifest.guideAgreed,
      manifest.sourcesVerified,
      manifest.independentLabels,
      manifest.labelsAdjudicated,
      manifest.lexicalVerified,
    ].every((v) => v === true),
    'Human confirmations required',
  );
  checkSources(items, manifest.sources);
  for (const k of flags)
    assert(
      typeof manifest.similarityReview[k] === 'string' && manifest.similarityReview[k].trim(),
      'Unresolved overlap ' + k,
    );
  const first = read<Sheet>('first'),
    second = read<Sheet>('second'),
    decisions = read<Decisions>('adjudication');
  const lexical = read<Lexical>('lexical');
  const answers = lexicalLabels(adjudicate(items, first, second, decisions), lexical);
  assert(sampleComplete(answers), 'Incomplete sample');
  for (const target of ['present-perfect', 'purpose'])
    for (const length of ['short', 'embedded'])
      assert(
        answers.some((r) => r.target === target && r.lengthClass === length),
        'Missing focus stratum',
      );
  assert.deepEqual(auditLabels(answers), [], 'Invalid answer spans or omitted triggers');
  const lock = {
    kind: 'competition-confirmation' as const,
    protocolSha256: protocol(),
    inputsSha256: digest(inputs),
    answersSha256: digest(answers),
    annotationsSha256: digest([first, second, decisions, lexical]),
    provenanceSha256: digest(manifest),
    prelocked: true,
    independentLabels: true,
    labelsAdjudicated: true,
    sourcesVerified: true,
  };
  if (action === 'lock') {
    write('answers', answers);
    write('lock', lock);
    write('inputs', inputs);
    return;
  }
  assert.deepEqual(read('lock'), lock, 'Changed protocol or annotation');
  assert.equal(digest(read('answers')), lock.answersSha256);
  assert.equal(digest(read('inputs')), lock.inputsSha256);
  const predictions = read<Prediction[]>('predictions'),
    traces = read<TraceRow[]>('traces'),
    review = read<Review>('decisions');
  assert.deepEqual(read('started'), { lockSha256: digest(lock) });
  assert.deepEqual(
    read('receipt'),
    receipt(lock, predictions, traces),
    'Changed predictions or traces after inference',
  );
  check(answers, predictions, traces);
  reconcile(blinded(answers, predictions), review);
  const post = read<{ independentReviews: boolean; omissionsVerified: boolean }>('attestation');
  assert(post.independentReviews === true && post.omissionsVerified === true, 'Post-run review incomplete');
  const evidence: Evidence = {
    ...lock,
    reviewSha256: digest(review),
    tracesSha256: digest(traces),
    predictionsSha256: digest(predictions),
    independentReviews: true,
    omissionsVerified: true,
  };
  write('evidence', evidence);
}
