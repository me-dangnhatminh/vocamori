import { methodNames } from '../../shared/methods.ts';
import { buildReplay } from '../../shared/replay.ts';
import { arms, check, type Item, type Prediction, type Traces } from '../evaluation/protocol.ts';

function replayItems(rows: Item[], predictions: Prediction[], traces?: Traces[]) {
  check(rows, predictions, traces);
  return rows.map(({ id, text, pair }, i) => {
    const results = predictions[i];
    const unique = new Set(arms.map((a) => JSON.stringify(results[a])));
    const syntaxDiff = JSON.stringify(results.S) !== JSON.stringify(results.R);
    return { id, text, pair, results, traces: traces?.[i], changed: unique.size > 1, syntaxDiff };
  });
}

if (import.meta.main) buildReplay('contextual', methodNames(arms), replayItems);
