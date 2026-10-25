const LANGUAGES = new Set(["vi", "en", "ja", "ko", "fr", "es", "de"]);
const ENGINES = new Set(["google", "mymemory"]);
const MAX_TEXT_LENGTH = 2000;
const PROVIDER_TIMEOUT_MS = 8000;

async function fetchWithTimeout(input: URL, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function googleTranslate(text: string, sourceLanguage: string, targetLanguage: string) {
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", sourceLanguage);
  url.searchParams.set("tl", targetLanguage);
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", text);
  const response = await fetchWithTimeout(url);
  if (!response.ok) throw new Error("Google Translate request failed");
  const data: unknown = await response.json();
  const segments = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
  const translation = segments.length
    ? segments.map(part => Array.isArray(part) ? part[0] || "" : "").join("").trim()
    : "";
  if (!translation) throw new Error("Google Translate returned an empty translation");
  return translation;
}

async function myMemoryTranslate(text: string, sourceLanguage: string, targetLanguage: string) {
  if (new TextEncoder().encode(text).length > 500) throw new Error("MyMemory accepts up to 500 bytes per request");
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", text);
  url.searchParams.set("langpair", `${sourceLanguage}|${targetLanguage}`);
  const response = await fetchWithTimeout(url);
  if (!response.ok) throw new Error("MyMemory request failed");
  const data = await response.json() as { responseStatus?: number; responseData?: { translatedText?: string } };
  const translation = data.responseData?.translatedText?.trim();
  if (Number(data.responseStatus) !== 200 || !translation || translation.startsWith("MYMEMORY WARNING")) {
    throw new Error("MyMemory translation unavailable");
  }
  return translation;
}

export async function handleTranslationRequest(request: Request): Promise<Response> {
  let body: unknown;
  try { body = await request.json(); }
  catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Invalid request" }, { status: 400 });
  const input = body as Record<string, unknown>;
  const text = typeof input.text === "string" ? input.text.trim().normalize("NFC") : "";
  const sourceLanguage = input.sourceLanguage;
  const targetLanguage = input.targetLanguage;
  const engine = ENGINES.has(String(input.engine)) ? String(input.engine) : "google";
  if (!text || text.length > MAX_TEXT_LENGTH ||
    typeof sourceLanguage !== "string" || typeof targetLanguage !== "string" ||
    !LANGUAGES.has(sourceLanguage) || !LANGUAGES.has(targetLanguage)) {
    return Response.json({ error: "Invalid text or language" }, { status: 400 });
  }
  if (sourceLanguage === targetLanguage) return Response.json({ translation: text, engine: "identity", fallback: false });

  const providers: Array<[string, (text: string, sourceLanguage: string, targetLanguage: string) => Promise<string>]> = engine === "mymemory"
    ? [["mymemory", myMemoryTranslate], ["google", googleTranslate]]
    : [["google", googleTranslate], ["mymemory", myMemoryTranslate]];
  for (const [provider, translate] of providers) {
    try {
      const translation = await translate(text, sourceLanguage, targetLanguage);
      return Response.json({ translation, engine: provider, fallback: provider !== engine });
    } catch {}
  }
  return Response.json({ error: "Translation unavailable" }, { status: 503 });
}
