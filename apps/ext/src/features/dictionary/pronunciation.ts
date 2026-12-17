import { resolveSpeechLocale, selectPronunciation, type DictionaryResult, type EnglishAccent } from '@vocamori/shared';

/** Prefer dictionary audio for English, then fall back to the browser voice for the saved language. */
export function speakPronunciation(
  word: string,
  result: Partial<Pick<DictionaryResult, 'pronunciations'>> | null | undefined,
  sourceLanguage: string,
  preferred: EnglishAccent,
  unavailable: () => void,
  isCurrent: () => boolean = () => true,
): void {
  const variant = selectPronunciation(result?.pronunciations, preferred);
  const fallback = () => {
    if (!isCurrent()) return;
    if (window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
      const speech = new SpeechSynthesisUtterance(word);
      speech.lang = resolveSpeechLocale(sourceLanguage, preferred);
      window.speechSynthesis.speak(speech);
    } else unavailable();
  };
  if (sourceLanguage === 'en' && variant?.audio) {
    try {
      void new Audio(variant.audio).play().catch(fallback);
    } catch {
      fallback();
    }
  } else fallback();
}
