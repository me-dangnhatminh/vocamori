import { wordKey } from './index.ts';

export function matchesSavedWordQuery(
  entry: { word: string; translation?: string; context?: string; partOfSpeech?: string },
  query: string,
  includePartOfSpeech = false,
): boolean {
  const visibleText = `${entry.word} ${entry.translation || ''} ${entry.context || ''}`;
  return wordKey(includePartOfSpeech ? `${visibleText} ${entry.partOfSpeech || ''}` : visibleText).includes(
    wordKey(query.trim()),
  );
}
