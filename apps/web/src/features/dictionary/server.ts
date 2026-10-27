import { deriveLemmaCandidates } from "@lingora/shared";
const ALLOWED_AUDIO_HOSTS = new Set(["api.dictionaryapi.dev", "ssl.gstatic.com"]);
const WORD_PATTERN = /^\p{L}[\p{L}\p{M}'’\-]*$/u;


export async function handleDictionaryLookupRequest(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const word =
    body &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    typeof (body as Record<string, unknown>).word === "string"
      ? (body as Record<string, string>).word.trim().normalize("NFC")
      : "";
  if (!WORD_PATTERN.test(word) || word.length > 100) {
    return Response.json({ error: "Invalid word" }, { status: 400 });
  }
  try {
    const candidates = deriveLemmaCandidates(word);
    for (const candidate of candidates) {
      const response = await fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(candidate)}`,
      );
      if (!response.ok) continue;
      const data: unknown = await response.json();
      const entry = Array.isArray(data) ? data[0] || null : null;
      if (entry && typeof entry === "object") {
        const value = entry as Record<string, unknown>;
        const phonetics = Array.isArray(value.phonetics)
          ? value.phonetics.map(item => {
              if (!item || typeof item !== "object") return item;
              const phonetic = item as Record<string, unknown>;
              if (typeof phonetic.audio !== "string" || !phonetic.audio) return item;
              const proxy = new URL("/api/dictionary/audio", request.url);
              proxy.searchParams.set("url", phonetic.audio);
              return { ...phonetic, audio: proxy.toString() };
            })
          : value.phonetics;
        return Response.json({
          entry: {
            ...value,
            phonetics,
            surfaceWord: word,
            lemma: typeof value.word === "string" ? value.word : candidate,
          },
        });
      }
    }
    return Response.json({ entry: null });
  } catch {
    return Response.json({ error: "Dictionary unavailable" }, { status: 503 });
  }
}

export async function handleDictionaryAudioRequest(request: Request): Promise<Response> {
  const raw = new URL(request.url).searchParams.get("url") || "";
  try {
    const target = new URL(raw);
    if (target.protocol !== "https:" || !ALLOWED_AUDIO_HOSTS.has(target.hostname)) {
      return Response.json({ error: "Invalid audio URL" }, { status: 400 });
    }
    const response = await fetch(target);
    if (!response.ok || !response.body) {
      return Response.json({ error: "Audio unavailable" }, { status: 503 });
    }
    return new Response(response.body, {
      status: 200,
      headers: {
        "Content-Type": response.headers.get("content-type") || "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return Response.json({ error: "Audio unavailable" }, { status: 503 });
  }
}
