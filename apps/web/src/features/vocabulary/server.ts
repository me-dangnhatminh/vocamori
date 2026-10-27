import { userClient } from "../../lib/supabase/server";
import { SUPPORTED_LANGUAGES, type SavedWord } from "@lingora/shared";

type WordInput = Pick<SavedWord, "word" | "context" | "url" | "savedAt" | "deck" | "lemma" | "sourceLanguage" | "targetLanguage" | "partOfSpeech">;
const LANGUAGE_CODES = new Set<string>(SUPPORTED_LANGUAGES.map(language => language.code));
const LEXEME_CHUNK_SIZE = 250;

function parseWord(value: unknown, defaults: { sourceLanguage: string; targetLanguage: string }): WordInput | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const word = typeof item.word === "string" ? item.word.trim().normalize("NFC") : "";
  const lemma = typeof item.lemma === "string" ? item.lemma.trim().normalize("NFC") : word;
  const context = typeof item.context === "string" ? item.context.trim() : "";
  const url = typeof item.url === "string" ? item.url.trim() : "";
  const savedAt = typeof item.savedAt === "number" && Number.isFinite(item.savedAt) ? item.savedAt : Date.now();
  const sourceLanguage = typeof item.sourceLanguage === "string" ? item.sourceLanguage.trim().toLowerCase() : defaults.sourceLanguage;
  const targetLanguage = typeof item.targetLanguage === "string" ? item.targetLanguage.trim().toLowerCase() : defaults.targetLanguage;
  const partOfSpeech = typeof item.partOfSpeech === "string" ? item.partOfSpeech.trim().normalize("NFC") : "unknown";
  const legacyDeck = typeof item.book === "string" ? item.book : typeof item.desk === "string" ? item.desk : undefined;
  const deck = typeof item.deck === "string" ? item.deck.trim().normalize("NFC")
    : legacyDeck?.trim().normalize("NFC") || "My words";
  if (!word || word.length > 100 || !lemma || lemma.length > 100 || !deck || deck.length > 60 || context.length > 2000 || url.length > 2048 ||
      !LANGUAGE_CODES.has(sourceLanguage) || !LANGUAGE_CODES.has(targetLanguage) || !partOfSpeech || partOfSpeech.length > 80 ||
      savedAt < 0 || savedAt > Date.now() + 86400000) return null;
  if (url) {
    try {
      const parsedUrl = new URL(url);
      if (!new Set(["http:", "https:"]).has(parsedUrl.protocol)) return null;
    } catch { return null; }
  }
  return { word, context, url, savedAt, deck, lemma, sourceLanguage, targetLanguage, partOfSpeech };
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
          .select("word,lexeme_id")
          .eq("user_id", account.userId)
          .order("id", { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (error) return unavailable();
        words.push(...data.map(row => row.word));
        const lexemeIds = [...new Set(data.map(row => row.lexeme_id).filter((id): id is number => typeof id === "number"))];
        if (lexemeIds.length) {
          for (let formOffset = 0; ; formOffset += pageSize) {
            const { data: forms, error: formError } = await account.database.from("forms")
              .select("form").in("lexeme_id", lexemeIds).order("id", { ascending: true })
              .range(formOffset, formOffset + pageSize - 1);
            if (formError) return unavailable();
            words.push(...forms.map(row => row.form));
            if (forms.length < pageSize) break;
          }
        }
        if (data.length < pageSize) break;
      }
      return Response.json({ words: [...new Set(words)] });
    }
    const rawOffset = new URL(request.url).searchParams.get("offset") || "0";
    const offset = Number(rawOffset);
    if (!Number.isSafeInteger(offset) || offset < 0) return Response.json({ error: "Invalid offset" }, { status: 400 });
    const pageSize = 500;
    const { data, error } = await account.database.from("vocabs")
      .select("id,word,context,url,saved_at,deck,lexeme_id,target_language_code,review_stage,interval_days,ease_factor,reps,lapses,due_at,last_reviewed_at")
      .eq("user_id", account.userId)
      .order("saved_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) return unavailable();
    const lexemeIds = [...new Set(data.map(row => row.lexeme_id))];
    const { data: lexemes, error: lexemeError } = lexemeIds.length
      ? await account.database.from("lexemes").select("id,language_code,lemma,part_of_speech").in("id", lexemeIds)
      : { data: [], error: null };
    if (lexemeError) return unavailable();
    const lexemesById = new Map((lexemes || []).map(lexeme => [lexeme.id, lexeme]));
    return Response.json({ words: data.map(row => ({
      id: row.id, word: row.word, context: row.context, url: row.url,
      savedAt: new Date(row.saved_at).getTime(), deck: row.deck,
      sourceLanguage: lexemesById.get(row.lexeme_id)?.language_code || "en",
      targetLanguage: row.target_language_code,
      lemma: lexemesById.get(row.lexeme_id)?.lemma,
      partOfSpeech: lexemesById.get(row.lexeme_id)?.part_of_speech || "unknown",
      srs: { stage: row.review_stage, intervalDays: row.interval_days,
        easeFactor: row.ease_factor, reps: row.reps, lapses: row.lapses,
        dueAt: new Date(row.due_at).getTime(),
        lastReviewedAt: row.last_reviewed_at ? new Date(row.last_reviewed_at).getTime() : undefined },
    })), nextOffset: data.length === pageSize ? offset + pageSize : null });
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
      .eq("user_id", account.userId).eq("normalized_word", word.toLowerCase());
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
    const { data: preferences, error: preferencesError } = await account.database.from("user_preferences")
      .select("settings").eq("user_id", account.userId).maybeSingle();
    if (preferencesError) return unavailable();
    const settings = preferences?.settings && typeof preferences.settings === "object" && !Array.isArray(preferences.settings)
      ? preferences.settings as Record<string, unknown> : {};
    const storedSourceLanguage = typeof settings.sourceLanguage === "string" ? settings.sourceLanguage.toLowerCase() : "";
    const storedTargetLanguage = typeof settings.targetLanguage === "string" ? settings.targetLanguage.toLowerCase() : "";
    const defaults = {
      sourceLanguage: LANGUAGE_CODES.has(storedSourceLanguage) ? storedSourceLanguage : "en",
      targetLanguage: LANGUAGE_CODES.has(storedTargetLanguage) ? storedTargetLanguage : "vi",
    };
    const parsed = input.map(item => parseWord(item, defaults));
    if (parsed.some(item => !item)) return Response.json({ error: "Invalid word" }, { status: 400 });
    const parsedWords = parsed as WordInput[];
    const unique = new Map<string, WordInput>();
    for (const item of parsedWords) {
      unique.set(`${item.sourceLanguage}:${item.lemma?.toLowerCase() || item.word.toLowerCase()}:${item.partOfSpeech?.toLowerCase() || "unknown"}:${item.targetLanguage}`, item);
    }
    const words = [...unique.values()];
    const lexicalEntries = [...new Map(parsedWords.map(item => {
      const languageCode = item.sourceLanguage || defaults.sourceLanguage;
      const lemma = (item.lemma || item.word).normalize("NFC");
      const partOfSpeech = item.partOfSpeech?.toLowerCase() || "unknown";
      return [`${languageCode}:${lemma.toLowerCase()}:${partOfSpeech}:${item.word.toLowerCase()}`, {
        languageCode, lemma, form: item.word, partOfSpeech,
      }];
    })).values()];
    const ensuredLexemes = [];
    for (let offset = 0; offset < lexicalEntries.length; offset += LEXEME_CHUNK_SIZE) {
      const { data, error } = await account.database.rpc("ensure_lexemes", {
        p_entries: lexicalEntries.slice(offset, offset + LEXEME_CHUNK_SIZE),
      });
      if (error || !Array.isArray(data)) return unavailable();
      ensuredLexemes.push(...data);
    }
    const lexemeIds = new Map(ensuredLexemes.map(entry => [
      `${entry.language_code}:${entry.lemma_key}:${entry.part_of_speech}`, entry.lexeme_id,
    ]));
    const rows = words.map(item => {
      const sourceLanguage = item.sourceLanguage || defaults.sourceLanguage;
      const lemmaKey = (item.lemma || item.word).normalize("NFC").toLowerCase();
      const partOfSpeech = item.partOfSpeech?.toLowerCase() || "unknown";
      return {
        user_id: account.userId,
        lexeme_id: lexemeIds.get(`${sourceLanguage}:${lemmaKey}:${partOfSpeech}`),
        target_language_code: item.targetLanguage || defaults.targetLanguage,
        word: item.word, context: item.context, url: item.url,
        saved_at: new Date(item.savedAt).toISOString(), deck: item.deck,
      };
    });
    if (rows.some(row => !row.lexeme_id)) return unavailable();
    const { error } = await account.database.from("vocabs").upsert(rows, { onConflict: "user_id,lexeme_id,target_language_code" });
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
    const input = body && typeof body === "object" ? body as Record<string, unknown> : {};
    const rawDeck = typeof input.deck === "string" ? input.deck
      : typeof input.book === "string" ? input.book
        : typeof input.desk === "string" ? input.desk : "";
    const deck = rawDeck.trim().normalize("NFC");
    if (!deck || deck.length > 60) return Response.json({ error: "Invalid deck" }, { status: 400 });
    const { data, error } = await account.database.from("vocabs")
      .update({ deck }).eq("id", id).eq("user_id", account.userId)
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
