import { deckOf, isWordDue, wordKey, vocabularyIdentity, type SavedWord } from '@vocamori/shared';

export type PracticeScope = 'auto' | 'due' | 'extra' | 'selected' | 'filtered';
export interface PracticePlan {
  deck: string;
  scope: PracticeScope;
  limit?: number;
  identities?: ReadonlySet<string>;
}

/** Preserve input order and schedule semantics. Explicit subsets never widen on refresh. */
export function planPractice(words: SavedWord[], knownWords: string[], plan: PracticePlan) {
  const known = new Set(knownWords.map(wordKey));
  const subset = plan.scope === 'selected' || plan.scope === 'filtered';
  const candidates = words.filter(
    (word) =>
      (plan.deck === 'all' || deckOf(word) === plan.deck) &&
      (!subset || plan.identities?.has(vocabularyIdentity(word))),
  );
  const eligible = candidates.filter((word) => !known.has(wordKey(word.word)));
  const due = eligible.filter((word) => isWordDue(word));
  const fresh = eligible.filter((word) => !word.srs || word.srs.stage === 'new');
  const scheduled = new Set([...due, ...fresh]);
  const early = eligible.filter((word) => !scheduled.has(word));
  const extra = plan.scope === 'extra' || (plan.scope === 'auto' && !scheduled.size);
  const pool = subset
    ? eligible
    : plan.scope === 'due'
      ? due
      : extra
        ? early
        : eligible.filter((word) => scheduled.has(word));
  const limit = plan.limit === undefined ? pool.length : Math.min(500, Math.max(1, Math.trunc(plan.limit)));
  const queue = pool.slice(0, limit);
  return {
    queue,
    due: due.length,
    fresh: fresh.length,
    known: candidates.length - eligible.length,
    early: early.length,
    extra: queue.some((word) => !scheduled.has(word)),
  };
}

export function selectSidePanelPracticeQueue(words: SavedWord[], deck: string, knownWords: string[]): SavedWord[] {
  return planPractice(words, knownWords, { deck, scope: 'auto' }).queue;
}
