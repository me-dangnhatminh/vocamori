import { userClient } from "../../lib/supabase/server";
import type { Json } from "../../types/database";
import { normalizeLegacyDeckSettings, sanitizePreferenceSettings } from "@lingora/shared";

function normalizeStoredDeckSettings(value: unknown): Json {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return normalizeLegacyDeckSettings(value as Record<string, Json>) as Json;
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
    const settings = sanitizePreferenceSettings(body);
    if (!settings || !Object.keys(settings).length) {
      return Response.json({ error: "Invalid preferences" }, { status: 400 });
    }
    const { data: current, error: readError } = await account.database
      .from("user_preferences")
      .select("settings")
      .eq("user_id", account.userId)
      .maybeSingle();
    if (readError) return unavailable();
    const merged = { ...(normalizeStoredDeckSettings(current?.settings) as Record<string, Json>), ...settings } as Json;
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
