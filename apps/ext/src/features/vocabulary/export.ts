import { deckOf, type SavedWord } from '@vocamori/shared';

/** Bind the Side Panel download to the current library, rather than a stale snapshot. */
export function bindVocabularyExport(
  button: HTMLElement,
  getWords: () => readonly SavedWord[],
  onEmpty: () => void,
  onExported: (count: number) => void,
): void {
  button.addEventListener('click', () => {
    const words = getWords();
    if (!words.length) {
      onEmpty();
      return;
    }
    const quote = (value: unknown) => `"${String(value || '').replace(/"/g, '""')}"`;
    const rows = [
      ['Word', 'Translation', 'Phonetic', 'Deck', 'Context', 'URL', 'SavedAt', 'SRS_Stage'].join(','),
      ...words.map((word) =>
        [
          word.word,
          word.translation,
          word.phonetic,
          deckOf(word),
          word.context,
          word.url,
          new Date(word.savedAt || Date.now()).toISOString(),
          word.srs?.stage || 'new',
        ]
          .map(quote)
          .join(','),
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = `vocamori-vocabulary-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
    } finally {
      URL.revokeObjectURL(url);
    }
    onExported(words.length);
  });
}
