import type { SavedWord } from '@vocamori/shared';

export interface QuizQuestion {
  correct: string;
  choices: string[];
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}

function meaningKey(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/** Build choices from the current deck, preferring known translations. */
export async function buildQuizQuestion(
  current: SavedWord,
  words: readonly SavedWord[],
  cachedMeaning: (word: SavedWord) => string | undefined,
  loadMeaning: (word: SavedWord) => Promise<string>,
  random: () => number = Math.random,
  defaultTargetLanguage = 'vi',
): Promise<QuizQuestion> {
  const correct = (cachedMeaning(current) || (await loadMeaning(current))).trim();
  if (!correct) throw new Error('Không tải được nghĩa cho Quick Quiz.');
  const candidates = shuffled(
    words.filter(
      (word) =>
        word.id &&
        word.id !== current.id &&
        word.deck === current.deck &&
        (word.targetLanguage || defaultTargetLanguage) === (current.targetLanguage || defaultTargetLanguage) &&
        word.word.normalize('NFC').toLocaleLowerCase() !== current.word.normalize('NFC').toLocaleLowerCase(),
    ),
    random,
  );
  const seen = new Set([meaningKey(correct)]);
  const choices = [correct];
  const add = (meaning: string) => {
    const value = meaning.trim();
    const key = meaningKey(value);
    if (key && !seen.has(key)) {
      seen.add(key);
      choices.push(value);
    }
  };
  for (const word of candidates) {
    const cached = cachedMeaning(word);
    if (cached) add(cached);
    if (choices.length === 4) break;
  }
  if (choices.length < 4) {
    for (const word of candidates) {
      if (cachedMeaning(word)) continue;
      try {
        add(await loadMeaning(word));
      } catch {
        /* Other words may still provide a usable answer. */
      }
      if (choices.length === 4) break;
    }
  }
  if (choices.length < 2) throw new Error('Quick Quiz cần ít nhất hai nghĩa khác nhau trong Deck.');
  return { correct, choices: shuffled(choices, random) };
}
