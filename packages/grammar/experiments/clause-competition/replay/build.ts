import assert from 'node:assert/strict';
import { validate } from '../../../scripts/score.ts';
import type { Item } from '../../clause/evaluation/protocol.ts';
import { buildReplay } from '../../shared/replay.ts';
import type { Prediction, TraceRow } from '../infer.ts';
import { methods, variants } from '../methods.ts';

function replayItems(rows: Item[], predictions: Prediction[], traces?: TraceRow[]) {
  validate(rows);
  assert.equal(rows.length, predictions.length);
  if (traces) assert.equal(rows.length, traces.length);
  return rows.map(({ id, text, pair }, i) => {
    const results = predictions[i];
    assert.equal(results.id, id);
    if (traces) assert.equal(traces[i].id, id);
    for (const k of variants) validate([{ id, text, expected: results[k] }]);
    return { id, text, pair, results, traces: traces?.[i] };
  });
}

if (import.meta.main) buildReplay('competition', methods, replayItems);
