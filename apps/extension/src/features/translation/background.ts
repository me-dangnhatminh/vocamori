import { analyzeSourceText, MAX_SELECTION_TRANSLATION_CHARS, normalizeTranslationEngine, SUPPORTED_LANGUAGES, type DataRecord } from "@lingora/shared";
import { API_BASE_URL, apiRequest } from "../../shared/api";
import { readLocal, readSync, STORAGE_KEYS } from "../../shared/storage";
import { fetchDictionaryEntry } from "../dictionary/background";

const LANGUAGES = new Set<string>(SUPPORTED_LANGUAGES.map(language => language.code));
const CACHE_TTL_MS = 5 * 60 * 1000;

type Sender = { url?: string; tab?: { id?: number; url?: string } };
type TranslationMessage = DataRecord & {
  word?: unknown;
  text?: unknown;
  source?: unknown;
  sourceLanguage?: unknown;
  language?: unknown;
  engine?: unknown;
  context?: unknown;
  apiKey?: unknown;
  model?: unknown;
  compare?: unknown;
};

interface DirectTranslateOutput {
  translation: string;
  engine: string;
  fallback: boolean;
  alternatives?: string[];
  comparisons?: Array<{ engine: string; translation: string; latencyMs: number }>;
}

async function googleDirectTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
): Promise<{ translation: string; alternatives?: string[] }> {
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", sourceLanguage);
  url.searchParams.set("tl", targetLanguage);
  url.searchParams.append("dt", "t");
  url.searchParams.append("dt", "bd");
  url.searchParams.set("q", text);
  const response = await fetch(url.toString());
  if (!response.ok) throw new Error("Google Translate request failed");
  const data: unknown = await response.json();
  const segments = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
  const translation = segments.length
    ? segments.map(part => (Array.isArray(part) ? part[0] || "" : "")).join("").trim()
    : "";
  if (!translation) throw new Error("Google Translate returned empty translation");
  const alternatives: string[] = [];
  if (Array.isArray(data) && Array.isArray(data[1])) {
    for (const posBlock of data[1]) {
      if (Array.isArray(posBlock) && typeof posBlock[0] === "string" && Array.isArray(posBlock[1])) {
        const terms = posBlock[1].filter((item): item is string => typeof item === "string").slice(0, 4);
        if (terms.length) alternatives.push(`${posBlock[0]}: ${terms.join(", ")}`);
      }
    }
  }
  return { translation, ...(alternatives.length ? { alternatives } : {}) };
}

async function myMemoryDirectTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
): Promise<{ translation: string }> {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let chunk = "";
  let bytes = 0;
  for (const character of text) {
    const size = encoder.encode(character).length;
    if (bytes + size > 460) {
      const split = chunk.lastIndexOf(" ");
      if (split > 0) {
        chunks.push(chunk.slice(0, split + 1));
        chunk = chunk.slice(split + 1);
        bytes = encoder.encode(chunk).length;
      } else {
        chunks.push(chunk);
        chunk = "";
        bytes = 0;
      }
    }
    chunk += character;
    bytes += size;
  }
  if (chunk) chunks.push(chunk);
  const translated: string[] = [];
  for (const part of chunks) {
    const url = new URL("https://api.mymemory.translated.net/get");
    url.searchParams.set("q", part);
    url.searchParams.set("langpair", `${sourceLanguage}|${targetLanguage}`);
    const response = await fetch(url.toString());
    if (!response.ok) throw new Error("MyMemory request failed");
    const data = (await response.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    const translation = data.responseData?.translatedText?.trim();
    if (Number(data.responseStatus) !== 200 || !translation || translation.startsWith("MYMEMORY WARNING")) {
      throw new Error("MyMemory translation unavailable");
    }
    translated.push(translation);
  }
  return { translation: translated.join(" ") };
}

async function libreDirectTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
): Promise<{ translation: string }> {
  const url = `https://lingva.ml/api/v1/${encodeURIComponent(sourceLanguage)}/${encodeURIComponent(targetLanguage)}/${encodeURIComponent(text)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error("LibreTranslate/Lingva request failed");
  const data = (await response.json()) as { translation?: string };
  if (!data.translation?.trim()) throw new Error("LibreTranslate returned empty translation");
  return { translation: data.translation.trim() };
}

async function siliconFlowDirectTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  apiKey?: string,
  model = "Qwen/Qwen2.5-7B-Instruct",
): Promise<{ translation: string }> {
  if (!apiKey) throw new Error("SiliconFlow API key required");
  const response = await fetch("https://api.siliconflow.cn/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 800,
      messages: [
        {
          role: "system",
          content: `Translate accurately from ${sourceLanguage} to ${targetLanguage}. Output ONLY the translated text.`,
        },
        { role: "user", content: text },
      ],
    }),
  });
  if (!response.ok) throw new Error("SiliconFlow request failed");
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error("SiliconFlow returned empty translation");
  return { translation: content };
}

async function directFallbackTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  preferredEngine: string,
  apiKey?: string,
  model?: string,
): Promise<DirectTranslateOutput> {
  const runners: Record<string, () => Promise<{ translation: string; alternatives?: string[] }>> = {
    google: () => googleDirectTranslate(text, sourceLanguage, targetLanguage),
    siliconflow: () => siliconFlowDirectTranslate(text, sourceLanguage, targetLanguage, apiKey, model),
    mymemory: () => myMemoryDirectTranslate(text, sourceLanguage, targetLanguage),
    libretranslate: () => libreDirectTranslate(text, sourceLanguage, targetLanguage),
    microsoft: () => googleDirectTranslate(text, sourceLanguage, targetLanguage),
  };
  const order = [
    preferredEngine,
    ...["google", "mymemory", "libretranslate"].filter(item => item !== preferredEngine),
  ];
  for (const name of order) {
    const runner = runners[name];
    if (!runner) continue;
    try {
      const res = await runner();
      return {
        translation: res.translation,
        engine: name,
        fallback: name !== preferredEngine,
        ...(res.alternatives ? { alternatives: res.alternatives } : {}),
      };
    } catch (err) {
      if (err instanceof TypeError) {
        // Network/fetch mock completely offline
        throw err;
      }
    }
  }
  throw new Error("Translation unavailable");
}


export function createTranslationService() {
  const cache = new Map<string, { translation: string; engine?: string; cachedAt: number }>();

  const preferredModel = async (): Promise<string | undefined> => {
    try {
      const { siliconflowModel } = await readSync({ siliconflowModel: "" });
      return typeof siliconflowModel === "string" && siliconflowModel.trim().length <= 100
        ? siliconflowModel.trim() || undefined : undefined;
    } catch { return undefined; }
  };

  const translateFull = async (
    source: string,
    sourceLanguage: string,
    language: string,
    preferredEngine: unknown = "google",
    extra?: { context?: string; apiKey?: string; model?: string; compare?: boolean },
  ): Promise<DataRecord> => {
    const engine = normalizeTranslationEngine(preferredEngine);
    if (sourceLanguage === language) {
      return {
        translation: source,
        engine: "identity",
        fallback: false,
        analysis: analyzeSourceText(source),
      };
    }
    let result: DataRecord;
    const model = extra?.model !== undefined ? extra.model : ((engine === "siliconflow" || extra?.compare) ? await preferredModel() : undefined);
    try {
      let authenticated = false;
      if ((engine === "siliconflow" || extra?.compare) && !extra?.apiKey) {
        try { authenticated = Boolean((await readLocal(STORAGE_KEYS.session)).session); } catch { /* Anonymous translation remains available. */ }
      }
      result = await apiRequest<DataRecord>(
        "/api/translate",
        {
          method: "POST",
          body: JSON.stringify({
            text: source,
            sourceLanguage,
            targetLanguage: language,
            engine,
            ...(extra?.context ? { context: extra.context } : {}),
            ...(extra?.apiKey ? { apiKey: extra.apiKey } : {}),
            ...(model ? { model } : {}),
            ...(extra?.compare ? { compare: true } : {}),
          }),
        },
        authenticated,
        18000,
      );
    } catch (error) {
      if (error instanceof TypeError) {
        try {
          const direct = await directFallbackTranslate(
            source,
            sourceLanguage,
            language,
            engine,
            extra?.apiKey,
            model,
          );
          return {
            ...direct,
            analysis: analyzeSourceText(source),
          };
        } catch {
          const localHint =
            API_BASE_URL === "http://localhost:3000"
              ? " Start pnpm dev:web or rebuild with EXTENSION_API_ORIGIN."
              : " Check the API origin and your connection.";
          throw new Error(`Cannot reach Lingora API at ${API_BASE_URL}.${localHint}`);
        }
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error("Lingora API timed out. Try again.");
      }
      throw error;
    }
    if (!result.translation) throw new Error("Translation unavailable");
    return {
      ...result,
      translation: String(result.translation),
      engine: typeof result.engine === "string" ? result.engine : engine,
      analysis: result.analysis || analyzeSourceText(source),
    };
  };

  const translate = async (
    source: string,
    sourceLanguage: string,
    language: string,
    preferredEngine: unknown = "google",
    model?: string,
  ): Promise<string> => {
    const res = await translateFull(source, sourceLanguage, language, preferredEngine, { model });
    return String(res.translation);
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
    if (
      !word ||
      word.length > 100 ||
      (!singleWord && !validPhrase) ||
      typeof sourceLanguage !== "string" ||
      !LANGUAGES.has(sourceLanguage) ||
      typeof language !== "string" ||
      !LANGUAGES.has(language)
    ) {
      throw new Error("Invalid word or language");
    }
    const [translationResult, dictionaryResult] = await Promise.allSettled([
      translateFull(word, sourceLanguage, language, engine),
      singleWord && sourceLanguage === "en" ? fetchDictionaryEntry(word) : Promise.resolve(null),
    ]);
    const entry = dictionaryResult.status === "fulfilled" ? dictionaryResult.value : null;
    const txData = translationResult.status === "fulfilled" ? translationResult.value : null;
    const translation = txData ? String(txData.translation || "") : "";
    if (!entry && !translation) {
      throw translationFailure(translationResult, "Lookup unavailable. Check your connection and try again.");
    }
    return {
      translation,
      engine: txData?.engine || engine,
      alternatives: txData?.alternatives || [],
      phonetic: entry?.phonetic || "",
      pronunciations: entry?.pronunciations || {},
      definitions: entry?.definitions || [],
      lemma: entry?.lemma || "",
      synonyms: entry?.synonyms || [],
      dictionaryUnavailable: singleWord && sourceLanguage === "en" ? dictionaryResult.status === "rejected" : null,
    };
  };

  const translateSelection = async (message: TranslationMessage, sender: Sender): Promise<DataRecord> => {
    if (!isWebPage(sender.tab?.url)) throw new Error("Unsupported page");
    const text = typeof message.text === "string" ? message.text.trim().normalize("NFC") : "";
    const sourceLanguage = message.sourceLanguage;
    const language = message.language;
    const engine = normalizeTranslationEngine(message.engine);
    const context = typeof message.context === "string" ? message.context.trim().slice(0, 500) : undefined;
    const apiKey = typeof message.apiKey === "string" ? message.apiKey.trim() : undefined;
    const model = typeof message.model === "string" ? message.model.trim() : undefined;
    const compare = Boolean(message.compare);

    if (
      !text ||
      text.length > MAX_SELECTION_TRANSLATION_CHARS ||
      typeof sourceLanguage !== "string" ||
      !LANGUAGES.has(sourceLanguage) ||
      typeof language !== "string" ||
      !LANGUAGES.has(language)
    ) {
      throw new Error("Select up to 2,000 characters and check the language settings.");
    }
    const singleWord = /^\p{L}[\p{L}\p{M}'’\-]*$/u.test(text);
    const [translationResult, dictionaryResult] = await Promise.allSettled([
      translateFull(text, sourceLanguage, language, engine, { context, apiKey, model, compare }),
      singleWord && sourceLanguage === "en" ? fetchDictionaryEntry(text) : Promise.resolve(null),
    ]);
    const entry = dictionaryResult.status === "fulfilled" ? dictionaryResult.value : null;
    const txData = translationResult.status === "fulfilled" ? translationResult.value : null;
    const translation = txData ? String(txData.translation || "") : "";
    if (!entry && !translation) {
      throw translationFailure(translationResult, "Translation unavailable. Check your connection and try again.");
    }
    return {
      translation,
      engine: txData?.engine || engine,
      fallback: Boolean(txData?.fallback),
      alternatives: txData?.alternatives || [],
      comparisons: txData?.comparisons || [],
      analysis: txData?.analysis || analyzeSourceText(text),
      phonetic: entry?.phonetic || "",
      pronunciations: entry?.pronunciations || {},
      definitions: entry?.definitions || [],
      lemma: entry?.lemma || "",
      synonyms: entry?.synonyms || [],
      dictionaryUnavailable: singleWord && sourceLanguage === "en" ? dictionaryResult.status === "rejected" : null,
    };
  };

  const translateCaption = async (message: TranslationMessage, sender: Sender): Promise<DataRecord> => {
    if (!sender.tab?.url?.startsWith("https://www.youtube.com/")) throw new Error("Unsupported page");
    const source = typeof message.source === "string" ? message.source.trim() : "";
    const sourceLanguage = message.sourceLanguage;
    const language = message.language;
    const engine = normalizeTranslationEngine(message.engine);
    if (
      !source ||
      source.length > 2000 ||
      typeof language !== "string" ||
      !LANGUAGES.has(language) ||
      typeof sourceLanguage !== "string" ||
      !LANGUAGES.has(sourceLanguage)
    ) {
      throw new Error("Invalid caption or language");
    }
    const model = engine === "siliconflow" ? await preferredModel() : undefined;
    const key = JSON.stringify([engine, model || "", sourceLanguage, language, source]);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      return { translation: cached.translation, engine: cached.engine || engine };
    }
    if (cached) cache.delete(key);
    const translation = await translate(source, sourceLanguage, language, engine, model || "");
    if (cache.size >= 300) cache.delete(cache.keys().next().value!);
    cache.set(key, { translation, engine, cachedAt: Date.now() });
    return { translation, engine };
  };

  return { lookupWord, translateSelection, translateCaption };
}

function translationFailure(result: PromiseSettledResult<unknown>, fallback: string): Error {
  if (
    result.status === "rejected" &&
    result.reason instanceof Error &&
    /^(Cannot reach Lingora API|Lingora API timed out)/.test(result.reason.message)
  ) {
    return result.reason;
  }
  return new Error(fallback);
}

function isPopup(url: string | undefined): boolean {
  return url === chrome.runtime.getURL("popup.html") || url === chrome.runtime.getURL("vocabulary.html");
}

function isWebPage(url: string | undefined): boolean {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}
