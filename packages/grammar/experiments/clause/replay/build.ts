import { prepare } from '../../shared/passage.ts';
import { buildReplay } from '../../shared/replay.ts';
import { arms, check, type Item, type Prediction, type Traces } from '../evaluation/protocol.ts';
import { methodNames } from '../../shared/methods.ts';

function replayItems(rows: Item[], predictions: Prediction[], traces?: Traces[]) {
  check(rows, predictions, traces);
  return rows.map(({ id, text, pair }, i) => {
    // Role indices are sentence-local. Preserve case, apostrophes and repeated words.
    const words =
      traces && prepare({ id, text }).tokens.map((tokens) => tokens.map(({ start, end }) => text.slice(start, end)));
    return { id, text, pair, results: predictions[i], traces: traces?.[i], words };
  });
}

if (import.meta.main) buildReplay('clause', methodNames(arms), replayItems);
