/** Keep user content out of HTML parsing, including dictionary and page text. */
export function savedWordText(entry: { word: string; translation?: string; context?: string }) {
  const word = document.createElement('strong');
  word.textContent = entry.word;
  function line(value: string, className: string) {
    const el = document.createElement('p');
    el.textContent = value;
    el.className = className;
    return el;
  }
  return {
    word,
    meaning: entry.translation ? line(entry.translation, 'word-context word-translation') : null,
    context: entry.context ? line('“' + entry.context + '”', 'word-context') : null,
  };
}
