import { resolveSpeechLocale } from "@lingora/shared";

/** Prefer dictionary audio for English, then fall back to the browser voice for the saved language. */
export function speakPronunciation(word: string, result: any, sourceLanguage: string, preferred: "US" | "UK", unavailable: () => void): void {
  const variant = result?.pronunciations?.[preferred] || result?.pronunciations?.[preferred === "UK" ? "US" : "UK"];
  const fallback = () => {
    if (window.speechSynthesis && typeof SpeechSynthesisUtterance !== "undefined") {
      const speech = new SpeechSynthesisUtterance(word);
      speech.lang = resolveSpeechLocale(sourceLanguage, preferred);
      window.speechSynthesis.speak(speech);
    } else unavailable();
  };
  if (sourceLanguage === "en" && variant?.audio) {
    try { void new Audio(variant.audio).play().catch(fallback); } catch { fallback(); }
  } else fallback();
}
