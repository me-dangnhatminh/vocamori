import { deckOf, isWordDue, wordKey, type SavedWord } from '@vocamori/shared';

/** Snapshot the selected Deck, prioritizing eligible reviews and new words. */
export function selectSidePanelPracticeQueue(words: SavedWord[], deck: string, knownWords: string[]): SavedWord[] {
  const known = new Set(knownWords.map(wordKey));
  const eligible = words.filter((word) => (deck === 'all' || deckOf(word) === deck) && !known.has(wordKey(word.word)));
  const due = eligible.filter((word) => isWordDue(word) || !word.srs || word.srs.stage === 'new');
  return due.length ? due : eligible;
}
