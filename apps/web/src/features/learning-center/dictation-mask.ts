/** Show word length and punctuation without placing the answer's letters in the rendered prompt. */
export function maskDictationPrompt(text: string, revealFirstLetter = false): string {
  let firstLetterShown = false;
  return [...text].map(char => {
    if (!/[\p{L}\p{M}]/u.test(char)) return char;
    if (revealFirstLetter && !firstLetterShown && /\p{L}/u.test(char)) {
      firstLetterShown = true;
      return char;
    }
    return "•";
  }).join("");
}
