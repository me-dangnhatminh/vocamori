import { API_BASE_URL, apiRequest } from "../../shared/api";
import type { DataRecord } from "../../shared/types";
import { fetchDictionaryEntry } from "../dictionary/background";

const LANGUAGES = new Set(["vi", "en", "ja", "ko", "fr", "es", "de"]);
const TRANSLATION_ENGINES = new Set(["google", "mymemory"]);
const CACHE_TTL_MS = 5 * 60 * 1000;

type Sender = { url?: string; tab?: { id?: number; url?: string } };
type TranslationMessage = DataRecord & {
  word?: unknown;
  text?: unknown;
  source?: unknown;
  sourceLanguage?: unknown;
  language?: unknown;
  engine?: unknown;
};

export function createTranslationService() {
  const cache = new Map<string, { translation: string; cachedAt: number }>();
  const translate = async (
    source: string,
    sourceLanguage: string,
    language: string,
    preferredEngine: unknown = "google",
  ): Promise<string> => {
    if (sourceLanguage === language) return source;
    let result: DataRecord;
    try {
      result = await apiRequest<DataRecord>("/api/translate", {
        method: "POST",
        body: JSON.stringify({
          text: source,
          sourceLanguage,
          targetLanguage: language,
          engine: normalizeTranslationEngine(preferredEngine),
        }),
      }, false, 18000);
    } catch (error) {
      if (error instanceof TypeError) {
        const localHint = API_BASE_URL === "http://localhost:3000" ? " Start pnpm dev:web or rebuild with EXTENSION_API_ORIGIN." : " Check the API origin and your connection.";
        throw new Error(`Cannot reach Lingora API at ${API_BASE_URL}.${localHint}`);
      }
      if (error instanceof Error && error.name === "AbortError") throw new Error("Lingora API timed out. Try again.");
      throw error;
    }
    if (!result.translation) throw new Error("Translation unavailable");
    return String(result.translation);
  };

  const lookupWord = async (message: TranslationMessage, sender: Sender): Promise<DataRecord> => {
    const popup = isPopup(sender.url);
    if (!popup && !isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
    const word = typeof message.word === "string" ? message.word.trim().normalize("NFC") : "";
    const sourceLanguage = message.sourceLanguage;
    const language = message.language;
    const engine = normalizeTranslationEngine(message.engine);
    const singleWord = /^\p{L}[\p{L}\p{M}'’\-]*$/u.test(word);
    const validPhrase = popup && /^[\p{L}\p{M}\p{N}\s'’.,!?\-]+$/u.test(word);
    if (!word || word.length > 100 || (!singleWord && !validPhrase) ||
      typeof sourceLanguage !== "string" || !LANGUAGES.has(sourceLanguage) ||
      typeof language !== "string" || !LANGUAGES.has(language)) {
      throw new Error("Invalid word or language");
    }
    const [translationResult, dictionaryResult] = await Promise.allSettled([
      translate(word, sourceLanguage, language, engine),
      singleWord && sourceLanguage === "en" ? fetchDictionaryEntry(word) : Promise.resolve(null),
    ]);
    const entry = dictionaryResult.status === "fulfilled" ? dictionaryResult.value : null;
    const translation = translationResult.status === "fulfilled" ? translationResult.value : "";
    if (!entry && !translation) throw translationFailure(translationResult, "Lookup unavailable. Check your connection and try again.");
    return {
      translation,
      phonetic: entry?.phonetic || "",
      pronunciations: entry?.pronunciations || {},
      definitions: entry?.definitions || [],
      dictionaryUnavailable: singleWord && sourceLanguage === "en" ? dictionaryResult.status === "rejected" : null,
    };
  };

  const translateSelection = async (message: TranslationMessage, sender: Sender): Promise<DataRecord> => {
    if (!isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
    const text = typeof message.text === "string" ? message.text.trim().normalize("NFC") : "";
    const sourceLanguage = message.sourceLanguage;
    const language = message.language;
    const engine = normalizeTranslationEngine(message.engine);
    if (!text || text.length > 1000 || typeof sourceLanguage !== "string" || !LANGUAGES.has(sourceLanguage) ||
      typeof language !== "string" || !LANGUAGES.has(language)) {
      throw new Error("Select up to 1,000 characters and check the language settings.");
    }
    const singleWord = /^\p{L}[\p{L}\p{M}'’\-]*$/u.test(text);
    const [translationResult, dictionaryResult] = await Promise.allSettled([
      translate(text, sourceLanguage, language, engine),
      singleWord && sourceLanguage === "en" ? fetchDictionaryEntry(text) : Promise.resolve(null),
    ]);
    const entry = dictionaryResult.status === "fulfilled" ? dictionaryResult.value : null;
    const translation = translationResult.status === "fulfilled" ? translationResult.value : "";
    if (!entry && !translation) throw translationFailure(translationResult, "Translation unavailable. Check your connection and try again.");
    return {
      translation,
      phonetic: entry?.phonetic || "",
      pronunciations: entry?.pronunciations || {},
      definitions: entry?.definitions || [],
      dictionaryUnavailable: singleWord && sourceLanguage === "en" ? dictionaryResult.status === "rejected" : null,
    };
  };

  const translateCaption = async (message: TranslationMessage, sender: Sender): Promise<DataRecord> => {
    if (!sender.tab?.url?.startsWith("https://www.youtube.com/")) throw new Error("Unsupported page");
    const source = typeof message.source === "string" ? message.source.trim() : "";
    const sourceLanguage = message.sourceLanguage;
    const language = message.language;
    const engine = normalizeTranslationEngine(message.engine);
    if (!source || source.length > 2000 || typeof language !== "string" || !LANGUAGES.has(language) ||
      typeof sourceLanguage !== "string" || !LANGUAGES.has(sourceLanguage)) {
      throw new Error("Invalid caption or language");
    }
    const key = `${engine}:${sourceLanguage}:${language}:${source}`;
    const cached = cache.get(key);
    if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) return { translation: cached.translation };
    if (cached) cache.delete(key);
    const translation = await translate(source, sourceLanguage, language, engine);
    if (cache.size >= 300) cache.delete(cache.keys().next().value!);
    cache.set(key, { translation, cachedAt: Date.now() });
    return { translation };
  };
  return { lookupWord, translateSelection, translateCaption };
}

function normalizeTranslationEngine(engine: unknown): string {
  return typeof engine === "string" && TRANSLATION_ENGINES.has(engine) ? engine : "google";
}

function translationFailure(result: PromiseSettledResult<string>, fallback: string): Error {
  if (result.status === "rejected" && result.reason instanceof Error &&
    /^(Cannot reach Lingora API|Lingora API timed out)/.test(result.reason.message)) return result.reason;
  return new Error(fallback);
}

function isPopup(url: string | undefined): boolean {
  return url === chrome.runtime.getURL("popup.html") || url === chrome.runtime.getURL("vocabulary.html");
}

function isWebPage(url: string | undefined): boolean {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}
