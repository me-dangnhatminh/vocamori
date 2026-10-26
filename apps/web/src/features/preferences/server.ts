import { userClient } from "../../lib/supabase/server";
import type { Json } from "../../types/database";
import { SUBTITLE_LANGUAGE_MODES, SUBTITLE_SPEED_OPTIONS, SUPPORTED_LANGUAGES } from "@lingora/shared";

const ALLOWED_KEYS = new Set([
  "enabled",
  "autoTranslateSelection",
  "savedWordHoverTranslation",
  "sourceLanguage",
  "targetLanguage",
  "translationEngine",
  "captionEngine",
  "siliconflowModel",
  "pronunciationAccent",
  "newWordsEnabled",
  "siteMode",
  "siteRules",
  "highlightStyle",
  "highlightColor",
  "knownWords",
  "activeDeck",
  "vocabularyDecks",
  "lookupCounts",
  "subtitleMode",
  "subtitleSpeed",
  "subtitleSecondaryLanguage",
  "subtitleFontSize",
  "autoPauseSubtitle",
  "bilingualParagraphMode",
]);

export function sanitizeSettings(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = { ...(value as Record<string, unknown>) };
  if (!("vocabularyDecks" in input)) {
    if ("vocabularyDesks" in input) input.vocabularyDecks = input.vocabularyDesks;
    else if ("vocabularyBooks" in input) input.vocabularyDecks = input.vocabularyBooks;
  }
  if (!("activeDeck" in input)) {
    if ("activeDesk" in input) input.activeDeck = input.activeDesk;
    else if ("activeBook" in input) input.activeDeck = input.activeBook;
  }
  delete input.vocabularyDesks;
  delete input.vocabularyBooks;
  delete input.activeDesk;
  delete input.activeBook;
  const output: Record<string, Json> = {};
  for (const [key, setting] of Object.entries(input)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    if (key === "knownWords" || key === "vocabularyDecks") {
      if (
        !Array.isArray(setting) ||
        setting.length > 500 ||
        setting.some(item => typeof item !== "string" || item.length > 60)
      ) {
        return null;
      }
      output[key] = [...new Set(setting.map(item => item.normalize("NFC").trim()).filter(Boolean))];
      continue;
    }
    if (key === "lookupCounts") {
      if (!setting || typeof setting !== "object" || Array.isArray(setting)) return null;
      const entries = Object.entries(setting as Record<string, unknown>);
      if (
        entries.length > 500 ||
        entries.some(
          ([word, count]) =>
            !/^\p{L}[\p{L}\p{M}'’\-]*$/u.test(word) ||
            typeof count !== "number" ||
            !Number.isInteger(count) ||
            count < 0 ||
            count > 1000000,
        )
      ) {
        return null;
      }
      output[key] = Object.fromEntries(entries) as { [key: string]: Json };
      continue;
    }
    if (key === "siteRules") {
      if (!setting || typeof setting !== "object" || Array.isArray(setting)) return null;
      const rules = setting as Record<string, unknown>;
      const normalized = { blacklist: rules.blacklist, whitelist: rules.whitelist };
      if (
        ![normalized.blacklist, normalized.whitelist].every(
          items =>
            Array.isArray(items) &&
            items.length <= 500 &&
            items.every(item => typeof item === "string" && item.length <= 253),
        )
      ) {
        return null;
      }
      output[key] = {
        blacklist: [...new Set((normalized.blacklist as string[]).map(item => item.toLowerCase().trim()).filter(Boolean))],
        whitelist: [...new Set((normalized.whitelist as string[]).map(item => item.toLowerCase().trim()).filter(Boolean))],
      };
      continue;
    }
    if (key === "subtitleSpeed") {
      if (typeof setting !== "number" || !(SUBTITLE_SPEED_OPTIONS as readonly number[]).includes(setting)) {
        return null;
      }
      output[key] = setting;
      continue;
    }
    if (key === "subtitleMode") {
      if (typeof setting !== "string" || !(SUBTITLE_LANGUAGE_MODES as readonly string[]).includes(setting)) return null;
      output[key] = setting;
      continue;
    }
    if (key === "subtitleSecondaryLanguage") {
      if (typeof setting !== "string" || !SUPPORTED_LANGUAGES.some(language => language.code === setting)) return null;
      output[key] = setting;
      continue;
    }
    if (key === "subtitleFontSize") {
      if (typeof setting !== "string" || !["sm", "md", "lg"].includes(setting)) return null;
      output[key] = setting;
      continue;
    }
    if (typeof setting !== "string" && typeof setting !== "boolean") return null;
    if (typeof setting === "string" && setting.length > 100) return null;
    output[key] = typeof setting === "string" ? setting.normalize("NFC").trim() : setting;
  }
  return output;
}

function normalizeStoredDeckSettings(value: unknown): Json {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const settings = { ...(value as Record<string, Json>) };
  if (!("vocabularyDecks" in settings)) {
    if ("vocabularyDesks" in settings) settings.vocabularyDecks = settings.vocabularyDesks;
    else if ("vocabularyBooks" in settings) settings.vocabularyDecks = settings.vocabularyBooks;
  }
  if (!("activeDeck" in settings)) {
    if ("activeDesk" in settings) settings.activeDeck = settings.activeDesk;
    else if ("activeBook" in settings) settings.activeDeck = settings.activeBook;
  }
  delete settings.vocabularyDesks;
  delete settings.vocabularyBooks;
  delete settings.activeDesk;
  delete settings.activeBook;
  return settings as Json;
}

function unauthorized() {
  return Response.json({ error: "Sign in required" }, { status: 401 });
}
function unavailable() {
  return Response.json({ error: "Preferences service unavailable" }, { status: 503 });
}

export async function handleGetPreferencesRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const { data, error } = await account.database
      .from("user_preferences")
      .select("settings,updated_at")
      .eq("user_id", account.userId)
      .maybeSingle();
    if (error) return unavailable();
    return Response.json({ settings: normalizeStoredDeckSettings(data?.settings), updatedAt: data?.updated_at || null });
  } catch {
    return unavailable();
  }
}

export async function handlePatchPreferencesRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const body: unknown = await request.json();
    const settings = sanitizeSettings(body);
    if (!settings || !Object.keys(settings).length) {
      return Response.json({ error: "Invalid preferences" }, { status: 400 });
    }
    const { data: current, error: readError } = await account.database
      .from("user_preferences")
      .select("settings")
      .eq("user_id", account.userId)
      .maybeSingle();
    if (readError) return unavailable();
    const merged = { ...(normalizeStoredDeckSettings(current?.settings) as Record<string, Json>), ...settings };
    const { data, error } = await account.database
      .from("user_preferences")
      .upsert({ user_id: account.userId, settings: merged, updated_at: new Date().toISOString() })
      .select("settings,updated_at")
      .single();
    if (error) return unavailable();
    return Response.json({ settings: data.settings, updatedAt: data.updated_at });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    return unavailable();
  }
}
