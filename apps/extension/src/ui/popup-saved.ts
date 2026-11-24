/** Match the visible text of a saved word, including its translation. */
export function matchesSavedWord(entry: { word: string; translation?: string; context?: string }, query: string): boolean {
  return `${entry.word} ${entry.translation || ""} ${entry.context || ""}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
}

/** Render user-provided text through textContent to avoid interpreting markup. */
export function renderSavedWordDetails(entry: { word: string; translation?: string; context?: string }, emptyContext: string): HTMLElement {
  const details = document.createElement("div");
  const word = document.createElement("b");
  word.textContent = entry.word;
  details.append(word);
  if (entry.translation) {
    const meaning = document.createElement("span");
    meaning.className = "word-meaning";
    meaning.textContent = entry.translation;
    details.append(meaning);
  }
  const context = document.createElement("small");
  context.textContent = entry.context || emptyContext;
  details.append(context);
  return details;
}
