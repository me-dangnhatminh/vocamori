/** Snapshot a deck at the start of a session so grading cannot shrink the queue. */
export function createPracticeQueue<T>(
  words: T[],
  inDeck: (word: T) => boolean,
  isDue: (word: T) => boolean,
): T[] {
  const deckWords = words.filter(inDeck);
  const due = deckWords.filter(isDue);
  return due.length ? due : deckWords;
}
