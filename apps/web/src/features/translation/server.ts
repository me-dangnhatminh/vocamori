import { analyzeSourceText, SUPPORTED_LANGUAGES, SUPPORTED_TRANSLATION_ENGINES } from "@lingora/shared";
import { userClient } from "../../lib/supabase/server";
const LANGUAGES = new Set<string>(SUPPORTED_LANGUAGES.map(language => language.code));
const ENGINES = SUPPORTED_TRANSLATION_ENGINES;
const MAX_TEXT_LENGTH = 2000;
const PROVIDER_TIMEOUT_MS = 8000;
const TRANSLATION_BUDGET_MS = 12000;

const LANGUAGE_NAMES: Record<string, string> = {
  vi: "Vietnamese",
  en: "English",
  ja: "Japanese",
  ko: "Korean",
  fr: "French",
  es: "Spanish",
  de: "German",
  zh: "Chinese",
  ru: "Russian",
  pt: "Portuguese",
  it: "Italian",
};

interface ProviderOptions {
  signal: AbortSignal;
  context?: string;
  apiKey?: string;
  model?: string;
}

type ProviderFn = (
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  options: ProviderOptions,
) => Promise<{ translation: string; alternatives?: string[]; model?: string }>;

function fetchWithTimeout(input: URL | string, signal: AbortSignal, init?: RequestInit, timeoutMs = PROVIDER_TIMEOUT_MS) {
  signal.throwIfAborted();
  return fetch(input, { ...init, signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) });
}

async function googleTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  { signal }: ProviderOptions,
): Promise<{ translation: string; alternatives?: string[] }> {
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", sourceLanguage);
  url.searchParams.set("tl", targetLanguage);
  url.searchParams.append("dt", "t");
  url.searchParams.append("dt", "bd");
  url.searchParams.set("q", text);
  const response = await fetchWithTimeout(url, signal);
  if (!response.ok) throw new Error("Google Translate request failed");
  const data: unknown = await response.json();
  const segments = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
  const translation = segments.length
    ? segments.map(part => (Array.isArray(part) ? part[0] || "" : "")).join("").trim()
    : "";
  if (!translation) throw new Error("Google Translate returned an empty translation");

  const alternatives: string[] = [];
  if (Array.isArray(data) && Array.isArray(data[1])) {
    for (const posBlock of data[1]) {
      if (Array.isArray(posBlock) && typeof posBlock[0] === "string" && Array.isArray(posBlock[1])) {
        const pos = posBlock[0];
        const terms = posBlock[1].filter((item): item is string => typeof item === "string").slice(0, 4);
        if (terms.length) alternatives.push(`${pos}: ${terms.join(", ")}`);
      }
    }
  }
  return { translation, ...(alternatives.length ? { alternatives } : {}) };
}

function splitTextByByteLimit(text: string, maxBytes = 460): string[] {
  const encoder = new TextEncoder();
  if (encoder.encode(text).length <= maxBytes) return [text];
  const sentences = text.split(/(?<=[.!?。！？\n])\s+/u).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (encoder.encode(candidate).length <= maxBytes) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      if (encoder.encode(sentence).length <= maxBytes) {
        current = sentence;
      } else {
        // Hard split by words if a single sentence exceeds 460 bytes
        const words = sentence.split(/\s+/);
        let wordChunk = "";
        for (const word of words) {
          const nextWordChunk = wordChunk ? `${wordChunk} ${word}` : word;
          if (encoder.encode(nextWordChunk).length <= maxBytes) {
            wordChunk = nextWordChunk;
          } else {
            if (wordChunk) chunks.push(wordChunk);
            wordChunk = word;
          }
        }
        current = wordChunk;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [text.slice(0, 200)];
}

async function myMemorySingleChunk(chunk: string, sourceLanguage: string, targetLanguage: string, signal: AbortSignal): Promise<string> {
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", chunk);
  url.searchParams.set("langpair", `${sourceLanguage}|${targetLanguage}`);
  const response = await fetchWithTimeout(url, signal);
  if (!response.ok) throw new Error("MyMemory request failed");
  const data = (await response.json()) as {
    responseStatus?: number;
    responseData?: { translatedText?: string };
  };
  const translation = data.responseData?.translatedText?.trim();
  if (
    Number(data.responseStatus) !== 200 ||
    !translation ||
    translation.startsWith("MYMEMORY WARNING") ||
    translation.startsWith("PLEASE SELECT TWO DISTINCT LANGUAGES")
  ) {
    throw new Error("MyMemory translation unavailable");
  }
  return translation;
}

async function myMemoryTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  { signal }: ProviderOptions,
): Promise<{ translation: string }> {
  const chunks = splitTextByByteLimit(text, 460);
  if (chunks.length > 5) throw new Error("Text too long for MyMemory chunking");
  const translatedChunks: string[] = [];
  for (const chunk of chunks) {
    translatedChunks.push(await myMemorySingleChunk(chunk, sourceLanguage, targetLanguage, signal));
  }
  const joined = translatedChunks.join(" ").trim();
  if (!joined) throw new Error("MyMemory returned empty translation");
  return { translation: joined };
}

async function siliconFlowTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  { signal, apiKey = "", model: requestedModel, context }: ProviderOptions,
): Promise<{ translation: string; model?: string }> {
  const model = (requestedModel || process.env.SILICONFLOW_MODEL || "Qwen/Qwen2.5-7B-Instruct").trim();
  if (!apiKey) {
    throw new Error("SiliconFlow API key not configured; falling back to free engine");
  }
  const sourceName = LANGUAGE_NAMES[sourceLanguage] || sourceLanguage;
  const targetName = LANGUAGE_NAMES[targetLanguage] || targetLanguage;
  const contextLine = context
    ? `\nSurrounding context (for disambiguation only, do not translate): "${context.slice(0, 400)}"`
    : "";

  const endpoints = [
    "https://api.siliconflow.cn/v1/chat/completions",
    "https://api.siliconflow.com/v1/chat/completions",
  ];

  for (const endpoint of endpoints) {
    try {
      const response = await fetchWithTimeout(
        new URL(endpoint),
        signal,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: 1024,
            messages: [
              {
                role: "system",
                content: `You are a precise bilingual translator from ${sourceName} to ${targetName}. Output ONLY the natural, accurate translation in ${targetName} without quotes or explanations.`,
              },
              {
                role: "user",
                content: `Translate into ${targetName}:\n${text}${contextLine}`,
              },
            ],
          }),
        },
        7500,
      );
      if (!response.ok) {
        await response.body?.cancel();
        continue;
      }
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content?.trim();
      if (content) return { translation: content.replace(/^["“]|["”]$/g, "").trim(), model };
    } catch {
      signal.throwIfAborted();
      // Try alternate SiliconFlow regional endpoint
    }
  }
  throw new Error("SiliconFlow translation unavailable");
}

async function libreTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  { signal }: ProviderOptions,
): Promise<{ translation: string }> {
  const mirrors = [
    `https://lingva.ml/api/v1/${encodeURIComponent(sourceLanguage)}/${encodeURIComponent(targetLanguage)}/${encodeURIComponent(text)}`,
    `https://translate.plausibility.cloud/api/v1/${encodeURIComponent(sourceLanguage)}/${encodeURIComponent(targetLanguage)}/${encodeURIComponent(text)}`,
  ];
  for (const mirror of mirrors) {
    try {
      const response = await fetchWithTimeout(new URL(mirror), signal, undefined, 6000);
      if (!response.ok) {
        await response.body?.cancel();
        continue;
      }
      const data = (await response.json()) as { translation?: string };
      const translation = data.translation?.trim();
      if (translation) return { translation };
    } catch {
      signal.throwIfAborted();
      // Try next public mirror
    }
  }
  throw new Error("LibreTranslate/Lingva mirrors unavailable");
}

async function microsoftFreeTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  { signal }: ProviderOptions,
): Promise<{ translation: string }> {
  // Uses Google clients=dict-chrome-ex neural endpoint as zero-key edge fallback when Bing auth token is absent
  const url = new URL("https://clients5.google.com/translate_a/t");
  url.searchParams.set("client", "dict-chrome-ex");
  url.searchParams.set("sl", sourceLanguage);
  url.searchParams.set("tl", targetLanguage);
  url.searchParams.set("q", text);
  const response = await fetchWithTimeout(url, signal, undefined, 6000);
  if (!response.ok) throw new Error("Microsoft/Edge fallback request failed");
  const data: unknown = await response.json();
  if (Array.isArray(data)) {
    const first = data[0];
    if (typeof first === "string" && first.trim()) return { translation: first.trim() };
    if (Array.isArray(first) && typeof first[0] === "string" && first[0].trim()) {
      return { translation: first[0].trim() };
    }
  }
  throw new Error("Microsoft/Edge translation unavailable");
}

const PROVIDER_MAP: Record<string, ProviderFn> = {
  google: googleTranslate,
  siliconflow: siliconFlowTranslate,
  mymemory: myMemoryTranslate,
  libretranslate: libreTranslate,
  microsoft: microsoftFreeTranslate,
};

function buildProviderOrder(preferredEngine: string): Array<[string, ProviderFn]> {
  const baseOrder = ["google", "mymemory", "libretranslate", "microsoft"];
  const ordered = [
    preferredEngine,
    ...baseOrder.filter(item => item !== preferredEngine),
  ].filter(name => PROVIDER_MAP[name]);
  return ordered.map(name => [name, PROVIDER_MAP[name]!]);
}



export async function handleTranslationRequest(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const text = typeof input.text === "string" ? input.text.trim().normalize("NFC") : "";
  const sourceLanguage = input.sourceLanguage;
  const targetLanguage = input.targetLanguage;
  const requestedEngine = typeof input.engine === "string" ? input.engine.trim().toLowerCase() : "google";
  const engine = ENGINES.has(requestedEngine) ? requestedEngine : "google";
  const context = typeof input.context === "string" ? input.context.trim().slice(0, 500) : undefined;
  let apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : undefined;
  if (!apiKey && process.env.SILICONFLOW_API_KEY && (engine === "siliconflow" || input.compare) && request.headers.has("authorization")) {
    try { if (await userClient(request)) apiKey = process.env.SILICONFLOW_API_KEY; } catch { /* Free providers remain available. */ }
  }
  const model = typeof input.model === "string" ? input.model.trim() : undefined;
  const compare = Boolean(input.compare);

  if (
    !text ||
    text.length > MAX_TEXT_LENGTH ||
    typeof sourceLanguage !== "string" ||
    typeof targetLanguage !== "string" ||
    !LANGUAGES.has(sourceLanguage) ||
    !LANGUAGES.has(targetLanguage)
  ) {
    return Response.json({ error: "Invalid text or language" }, { status: 400 });
  }

  const analysis = analyzeSourceText(text);

  if (sourceLanguage === targetLanguage) {
    return Response.json({
      translation: text,
      engine: "identity",
      fallback: false,
      analysis,
    });
  }

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TRANSLATION_BUDGET_MS)]);
  const options = { context, apiKey, model, signal };
  const compareEngines = compare ? ["google", "mymemory", "libretranslate", ...(apiKey ? ["siliconflow"] : [])] : [];
  if (compareEngines.length) {
    const settled = await Promise.allSettled(
      compareEngines.map(async name => {
        const started = Date.now();
        const fn = PROVIDER_MAP[name]!;
        const res = await fn(text, sourceLanguage, targetLanguage, options);
        return {
          engine: name,
          translation: res.translation,
          latencyMs: Date.now() - started,
          ...(res.model ? { model: res.model } : {}),
        };
      }),
    );
    const comparisons = settled
      .filter((item): item is PromiseFulfilledResult<{ engine: string; translation: string; latencyMs: number; model?: string }> => item.status === "fulfilled")
      .map(item => item.value);
    if (comparisons.length) {
      const primary = comparisons.find(c => c.engine === engine) || comparisons[0]!;
      return Response.json({
        translation: primary.translation,
        engine: primary.engine,
        fallback: primary.engine !== engine,
        comparisons,
        analysis,
      });
    }
  }

  const providers = buildProviderOrder(engine);
  for (const [provider, translate] of providers) {
    if (signal.aborted) break;
    if (compareEngines.includes(provider)) continue;
    try {
      const result = await translate(text, sourceLanguage, targetLanguage, options);
      return Response.json({
        translation: result.translation,
        engine: provider,
        fallback: provider !== engine,
        ...(result.alternatives ? { alternatives: result.alternatives } : {}),
        ...(result.model ? { model: result.model } : {}),
        analysis,
      });
    } catch {
      // Try next provider in fallback chain
    }
  }
  return Response.json({ error: "Translation unavailable" }, { status: 503 });
}
