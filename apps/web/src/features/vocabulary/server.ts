import { userClient } from "../../lib/supabase/server";
import type { SavedWord } from "@lingora/shared";

type WordInput = Pick<SavedWord, "word" | "context" | "url" | "savedAt" | "book">;

function parseWord(value: unknown): WordInput | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const word = typeof item.word === "string" ? item.word.trim().normalize("NFC") : "";
  const context = typeof item.context === "string" ? item.context.trim() : "";
  const url = typeof item.url === "string" ? item.url.trim() : "";
  const savedAt = typeof item.savedAt === "number" && Number.isFinite(item.savedAt) ? item.savedAt : Date.now();
  const book = typeof item.book === "string" ? item.book.trim().normalize("NFC") : "My words";
  if (!word || word.length > 100 || !book || book.length > 60 || context.length > 2000 || url.length > 2048 || savedAt < 0 || savedAt > Date.now() + 86400000) return null;
  if (url) {
    try {
      const parsedUrl = new URL(url);
      if (!new Set(["http:", "https:"]).has(parsedUrl.protocol)) return null;
    } catch { return null; }
  }
  return { word, context, url, savedAt, book };
}

function unavailable() { return Response.json({ error: "Vocabulary service unavailable" }, { status: 503 }); }
function unauthorized() { return Response.json({ error: "Sign in required" }, { status: 401 }); }

export async function handleListWordsRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    if (new URL(request.url).searchParams.get("view") === "terms") {
      const words: string[] = [];
      const pageSize = 1000;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await account.database.from("vocabs")
          .select("word")
          .eq("user_id", account.userId)
          .order("word", { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (error) return unavailable();
        words.push(...data.map(row => row.word));
        if (data.length < pageSize) break;
      }
      return Response.json({ words });
    }
    const { data, error } = await account.database.from("vocabs")
      .select("id,word,context,url,saved_at,book,review_stage,interval_days,ease_factor,reps,lapses,due_at,last_reviewed_at")
      .eq("user_id", account.userId)
      .order("saved_at", { ascending: false })
      .limit(500);
    if (error) return unavailable();
    return Response.json({ words: data.map(row => ({
      id: row.id, word: row.word, context: row.context, url: row.url,
      savedAt: new Date(row.saved_at).getTime(), book: row.book,
      srs: { stage: row.review_stage, intervalDays: row.interval_days,
        easeFactor: row.ease_factor, reps: row.reps, lapses: row.lapses,
        dueAt: new Date(row.due_at).getTime(),
        lastReviewedAt: row.last_reviewed_at ? new Date(row.last_reviewed_at).getTime() : undefined },
    })) });
  } catch { return unavailable(); }
}

export async function handleDeleteWordByNameRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const body: unknown = await request.json();
    const word = body && typeof body === "object" && "word" in body && typeof body.word === "string"
      ? body.word.trim().normalize("NFC") : "";
    if (!word || word.length > 100) return Response.json({ error: "Invalid word" }, { status: 400 });
    const { error } = await account.database.from("vocabs").delete()
      .eq("user_id", account.userId).eq("normalized_word", word.toLocaleLowerCase());
    if (error) return unavailable();
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    return unavailable();
  }
}

export async function handleSaveWordsRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const body: unknown = await request.json();
    const batch = body && typeof body === "object" && "words" in body ? (body as { words: unknown }).words : undefined;
    const input: unknown[] = Array.isArray(batch) ? batch : [body];
    if (!input.length || input.length > 500) return Response.json({ error: "Invalid words" }, { status: 400 });
    const parsed = input.map(parseWord);
    if (parsed.some(item => !item)) return Response.json({ error: "Invalid word" }, { status: 400 });
    const unique = new Map<string, WordInput>();
    for (const item of parsed as WordInput[]) unique.set(item.word.toLowerCase(), item);
    const rows = [...unique.values()].map(item => ({
      user_id: account.userId, word: item.word, context: item.context,
      url: item.url, saved_at: new Date(item.savedAt).toISOString(), book: item.book,
    }));
    const { error } = await account.database.from("vocabs").upsert(rows, { onConflict: "user_id,normalized_word" });
    if (error) return unavailable();
    return Response.json({ saved: rows.length });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    return unavailable();
  }
}

export async function handleMoveWordRequest(request: Request, params: Promise<{ id: string }>): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Invalid word ID" }, { status: 400 });
    const body: unknown = await request.json();
    const book = body && typeof body === "object" && "book" in body && typeof body.book === "string"
      ? body.book.trim().normalize("NFC") : "";
    if (!book || book.length > 60) return Response.json({ error: "Invalid book" }, { status: 400 });
    const { data, error } = await account.database.from("vocabs")
      .update({ book }).eq("id", id).eq("user_id", account.userId)
      .select("id").maybeSingle();
    if (error) throw error;
    if (!data) return Response.json({ error: "Word not found" }, { status: 404 });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    return Response.json({ error: "Vocabulary service unavailable" }, { status: 503 });
  }
}

export async function handleDeleteWordRequest(request: Request, params: Promise<{ id: string }>): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Invalid word ID" }, { status: 400 });
    const { error } = await account.database.from("vocabs").delete().eq("id", id).eq("user_id", account.userId);
    if (error) throw error;
    return Response.json({ ok: true });
  } catch { return Response.json({ error: "Vocabulary service unavailable" }, { status: 503 }); }
}
