const LANGUAGES = new Set(["vi", "en", "ja", "ko", "fr", "es", "de", "zh", "ru", "pt", "it"]);
const ENGINES = new Set(["google", "siliconflow", "mymemory", "libretranslate", "microsoft"]);
const MAX_TEXT_LENGTH = 2000;
const PROVIDER_TIMEOUT_MS = 8000;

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
  context?: string;
  apiKey?: string;
  model?: string;
}

type ProviderFn = (
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  options?: ProviderOptions,
) => Promise<{ translation: string; alternatives?: string[]; model?: string }>;

async function fetchWithTimeout(input: URL | string, init?: RequestInit, timeoutMs = PROVIDER_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function googleTranslate(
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
  const response = await fetchWithTimeout(url);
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

async function myMemorySingleChunk(chunk: string, sourceLanguage: string, targetLanguage: string): Promise<string> {
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", chunk);
  url.searchParams.set("langpair", `${sourceLanguage}|${targetLanguage}`);
  const response = await fetchWithTimeout(url);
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
): Promise<{ translation: string }> {
  const chunks = splitTextByByteLimit(text, 460);
  if (chunks.length > 5) throw new Error("Text too long for MyMemory chunking");
  const translatedChunks: string[] = [];
  for (const chunk of chunks) {
    translatedChunks.push(await myMemorySingleChunk(chunk, sourceLanguage, targetLanguage));
  }
  const joined = translatedChunks.join(" ").trim();
  if (!joined) throw new Error("MyMemory returned empty translation");
  return { translation: joined };
}

async function siliconFlowTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  options?: ProviderOptions,
): Promise<{ translation: string; model?: string }> {
  const apiKey = (options?.apiKey || process.env.SILICONFLOW_API_KEY || "").trim();
  const model = (options?.model || process.env.SILICONFLOW_MODEL || "Qwen/Qwen2.5-7B-Instruct").trim();
  if (!apiKey) {
    throw new Error("SiliconFlow API key not configured; falling back to free engine");
  }
  const sourceName = LANGUAGE_NAMES[sourceLanguage] || sourceLanguage;
  const targetName = LANGUAGE_NAMES[targetLanguage] || targetLanguage;
  const contextLine = options?.context
    ? `\nSurrounding context (for disambiguation only, do not translate): "${options.context.slice(0, 400)}"`
    : "";

  const endpoints = [
    "https://api.siliconflow.cn/v1/chat/completions",
    "https://api.siliconflow.com/v1/chat/completions",
  ];

  for (const endpoint of endpoints) {
    try {
      const response = await fetchWithTimeout(
        new URL(endpoint),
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
      if (!response.ok) continue;
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content?.trim();
      if (content) return { translation: content.replace(/^["“]|["”]$/g, "").trim(), model };
    } catch {
      // Try alternate SiliconFlow regional endpoint
    }
  }
  throw new Error("SiliconFlow translation unavailable");
}

async function libreTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
): Promise<{ translation: string }> {
  const mirrors = [
    `https://lingva.ml/api/v1/${encodeURIComponent(sourceLanguage)}/${encodeURIComponent(targetLanguage)}/${encodeURIComponent(text)}`,
    `https://translate.plausibility.cloud/api/v1/${encodeURIComponent(sourceLanguage)}/${encodeURIComponent(targetLanguage)}/${encodeURIComponent(text)}`,
  ];
  for (const mirror of mirrors) {
    try {
      const response = await fetchWithTimeout(new URL(mirror), undefined, 6000);
      if (!response.ok) continue;
      const data = (await response.json()) as { translation?: string };
      const translation = data.translation?.trim();
      if (translation) return { translation };
    } catch {
      // Try next public mirror
    }
  }
  throw new Error("LibreTranslate/Lingva mirrors unavailable");
}

async function microsoftFreeTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
): Promise<{ translation: string }> {
  // Uses Google clients=dict-chrome-ex neural endpoint as zero-key edge fallback when Bing auth token is absent
  const url = new URL("https://clients5.google.com/translate_a/t");
  url.searchParams.set("client", "dict-chrome-ex");
  url.searchParams.set("sl", sourceLanguage);
  url.searchParams.set("tl", targetLanguage);
  url.searchParams.set("q", text);
  const response = await fetchWithTimeout(url, undefined, 6000);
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

function lemmatizeEnglishWord(raw: string): string {
  const w = raw.toLowerCase().replace(/[^a-z'-]/g, "");
  if (w.length <= 3) return w;
  if (w.endsWith("ies") && w.length > 4) return w.slice(0, -3) + "y";
  if (w.endsWith("ves") && w.length > 4) return w.slice(0, -3) + "f";
  if (w.endsWith("ing") && w.length > 5) {
    const stem = w.slice(0, -3);
    return /(.)\1$/.test(stem) ? stem.slice(0, -1) : stem;
  }
  if (w.endsWith("ed") && w.length > 4) {
    const stem = w.slice(0, -2);
    return /(.)\1$/.test(stem) ? stem.slice(0, -1) : stem;
  }
  if (w.endsWith("es") && /(sh|ch|x|s|z)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) return w.slice(0, -1);
  return w;
}

export function analyzeSourceText(text: string) {
  const words = text.match(/[\p{L}\p{M}'’-]+/gu) || [];
  const sentences = text.split(/(?<=[.!?。！？])\s+/u).filter(Boolean);
  const avgWordLen = words.length
    ? words.reduce((sum, w) => sum + w.length, 0) / words.length
    : 0;
  const estimatedLevel: "A1-A2" | "B1-B2" | "C1-C2" =
    avgWordLen >= 6.2 || words.length >= 28 ? "C1-C2" : avgWordLen >= 4.8 || words.length >= 14 ? "B1-B2" : "A1-A2";

  const stopWords = new Set([
    "the", "and", "that", "have", "for", "not", "with", "you", "this", "but", "his",
    "from", "they", "say", "her", "she", "will", "one", "all", "would", "there", "their",
    "what", "out", "about", "who", "get", "which", "when", "make", "can", "like", "time",
    "just", "him", "know", "take", "into", "year", "your", "some", "could", "them", "see",
    "other", "than", "then", "now", "look", "only", "come", "its", "over", "think", "also",
    "was", "were", "are", "been", "has", "had", "way", "tell",
  ]);

  const seen = new Set<string>();
  const keyTerms: Array<{ word: string; lemma: string; role: string; note: string }> = [];
  for (const token of words) {
    const lower = token.toLocaleLowerCase();
    if (lower.length < 5 || stopWords.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    const lemma = lemmatizeEnglishWord(lower);
    const role = lower.endsWith("ly")
      ? "Adverb"
      : lower.endsWith("tion") || lower.endsWith("ment") || lower.endsWith("ness") || lower.endsWith("ence") || lower.endsWith("ance")
      ? "Noun"
      : lower.endsWith("ive") || lower.endsWith("ous") || lower.endsWith("ful") || lower.endsWith("able") || lower.endsWith("tle")
      ? "Adjective"
      : lower.endsWith("ing") || lower.endsWith("ed")
      ? "Verb form"
      : "Core term";
    keyTerms.push({
      word: token,
      lemma,
      role,
      note: lemma !== lower ? `Base form: "${lemma}"` : `High-utility ${role.toLowerCase()}`,
    });
    if (keyTerms.length >= 5) break;
  }

  const grammarPatterns: Array<{ pattern: string; explanation: string }> = [];
  if (/\bthere\s+(?:is|are|was|were)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: "There + be (Existential clause)",
      explanation: "Introduces the existence or presence of a state, idea, or distinction.",
    });
  }
  if (/\b(?:have|has|had)\s+\w+(?:ed|en)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: "Perfect Aspect (have/has + V-ed)",
      explanation: "Connects a past action or experience to the present moment.",
    });
  }
  if (/\b(?:although|however|despite|while|whereas|yet)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: "Contrastive Discourse Marker",
      explanation: "Signals a contrast or nuanced concession between two clauses.",
    });
  }
  if (/\b(?:in the way|the way that|how)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: "Manner Relative Clause",
      explanation: "Describes how an action is performed ('in the way [that] + clause').",
    });
  }
  if (!grammarPatterns.length && words.length > 3) {
    grammarPatterns.push({
      pattern: sentences.length > 1 ? "Multi-clause Discourse" : "Declarative Clause Structure",
      explanation: `Contains ${words.length} words across ${sentences.length || 1} sentence(s) (${estimatedLevel} complexity).`,
    });
  }

  return {
    wordCount: words.length,
    sentenceCount: Math.max(1, sentences.length),
    estimatedLevel,
    keyTerms,
    grammarPatterns,
  };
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
  const apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : undefined;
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

  if (compare) {
    const compareEngines = ["google", "mymemory", "libretranslate", ...(apiKey || process.env.SILICONFLOW_API_KEY ? ["siliconflow"] : [])];
    const settled = await Promise.allSettled(
      compareEngines.map(async name => {
        const started = Date.now();
        const fn = PROVIDER_MAP[name]!;
        const res = await fn(text, sourceLanguage, targetLanguage, { context, apiKey, model });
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
    try {
      const result = await translate(text, sourceLanguage, targetLanguage, { context, apiKey, model });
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
