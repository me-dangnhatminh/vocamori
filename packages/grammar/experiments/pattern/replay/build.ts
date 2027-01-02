import { methodNames } from '../../shared/methods.ts';
import { buildReplay } from '../../shared/replay.ts';
import { arms, check, type Item } from '../evaluation/report.ts';
import type { Prediction } from '../infer.ts';

function replayItems(rows: Item[], predictions: Prediction[]) {
  check(rows, predictions);
  return rows.map(({ id, text }, i) => {
    const results = predictions[i];
    const unique = new Set(arms.map((a) => JSON.stringify(results[a])));
    return { id, text, results, changed: unique.size > 1 };
  });
}

if (import.meta.main) buildReplay('pattern', methodNames(arms), replayItems);
