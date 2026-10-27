import { userClient } from "../../lib/supabase/server";
import { SUPPORTED_LANGUAGES, formatPaginationCursor, parsePaginationCursor } from "@lingora/shared";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const languages = new Set<string>(SUPPORTED_LANGUAGES.map(language => language.code));

function parseSentence(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const sourceText = typeof input.sourceText === "string" ? input.sourceText.trim().normalize("NFC") : "";
  const translatedText = typeof input.translatedText === "string" ? input.translatedText.trim().normalize("NFC") : "";
  const sourceLanguage = typeof input.sourceLanguage === "string" ? input.sourceLanguage : "en";
  const targetLanguage = typeof input.targetLanguage === "string" ? input.targetLanguage : "vi";
  const sourceUrl = typeof input.sourceUrl === "string" ? input.sourceUrl.trim() : "";
  const timestampMs = input.timestampMs == null ? null : input.timestampMs;
  const clientMutationId = input.clientMutationId;
  if (!sourceText || sourceText.length > 2000 || translatedText.length > 2000 ||
      !languages.has(sourceLanguage) || !languages.has(targetLanguage) ||
      sourceUrl.length > 2048 || !UUID.test(String(clientMutationId)) ||
      (timestampMs !== null && (typeof timestampMs !== "number" || !Number.isInteger(timestampMs) ||
        timestampMs < 0 || timestampMs > 864000000))) return null;
  if (sourceUrl) {
    try { if (!["http:", "https:"].includes(new URL(sourceUrl).protocol)) return null; }
    catch { return null; }
  }
  return { source_text: sourceText, translated_text: translatedText, source_language: sourceLanguage,
    target_language: targetLanguage, source_url: sourceUrl, timestamp_ms: timestampMs,
    client_mutation_id: clientMutationId as string };
}

function publicSentence(row: {
  id: string; source_text: string; translated_text: string; source_language: string;
  target_language: string; source_url: string; timestamp_ms: number | null; saved_at: string;
}) {
  return { id: row.id, sourceText: row.source_text, translatedText: row.translated_text,
    sourceLanguage: row.source_language, targetLanguage: row.target_language,
    sourceUrl: row.source_url, timestampMs: row.timestamp_ms, savedAt: new Date(row.saved_at).getTime() };
}

export async function handleListSentencesRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const params = new URL(request.url).searchParams;
    const offset = Number(params.get("offset") || "0");
    const rawCursor = params.get("cursor");
    const cursor = rawCursor ? parsePaginationCursor(rawCursor) : null;
    if (!Number.isSafeInteger(offset) || offset < 0 || (rawCursor && !cursor)) return Response.json({ error: "Invalid pagination" }, { status: 400 });
    let query = account.database.from("sentences")
      .select("id,source_text,translated_text,source_language,target_language,source_url,timestamp_ms,saved_at")
      .eq("user_id", account.userId).order("saved_at", { ascending: false }).order("id", { ascending: true });
    if (cursor) query = query.or(`saved_at.lt.${cursor.savedAtIso},and(saved_at.eq.${cursor.savedAtIso},id.gt.${cursor.id})`);
    const start = cursor ? 0 : offset;
    const { data, error } = await query.range(start, start + 499);
    if (error) throw error;
    return Response.json({ sentences: data.map(publicSentence),
      nextOffset: data.length === 500 && !cursor ? offset + 500 : null,
      nextCursor: data.length === 500 ? formatPaginationCursor(data[data.length - 1]!.saved_at, data[data.length - 1]!.id) : null,
    }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Sentences unavailable" }, { status: 503 });
  }
}

export async function handleSaveSentenceRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const input = parseSentence(await request.json());
    if (!input) return Response.json({ error: "Invalid sentence" }, { status: 400 });
    const { data, error } = await account.database.from("sentences")
      .insert({ user_id: account.userId, ...input })
      .select("id,source_text,translated_text,source_language,target_language,source_url,timestamp_ms,saved_at").single();
    if (error?.code === "23505") {
      const { data: existing, error: readError } = await account.database.from("sentences")
        .select("id,source_text,translated_text,source_language,target_language,source_url,timestamp_ms,saved_at")
        .eq("user_id", account.userId).eq("client_mutation_id", input.client_mutation_id).single();
      if (readError || !existing) throw readError;
      return Response.json({ sentence: publicSentence(existing), replayed: true },
        { headers: { "cache-control": "no-store" } });
    }
    if (error) throw error;
    return Response.json({ sentence: publicSentence(data) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    return Response.json({ error: "Sentences unavailable" }, { status: 503 });
  }
}

export async function handleDeleteSentenceRequest(request: Request, params: Promise<{ id: string }>): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const { id } = await params;
    if (!UUID.test(id)) return Response.json({ error: "Invalid sentence ID" }, { status: 400 });
    const { data, error } = await account.database.from("sentences").delete()
      .eq("id", id).eq("user_id", account.userId).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return Response.json({ error: "Sentence not found" }, { status: 404 });
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Sentences unavailable" }, { status: 503 });
  }
}
