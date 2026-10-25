import { apiRequest } from "../../shared/api";
import { STORAGE_KEYS, readLocal, writeLocal, writeSync } from "../../shared/storage";
import type { DataRecord, Session } from "../../shared/types";

export interface PreferencesResult extends DataRecord {
  settings?: DataRecord;
  updatedAt?: string | null;
}

export async function syncPreferences(patch: DataRecord | null = null): Promise<PreferencesResult> {
  const { session, pendingPreferences = {} } = await readLocal<{
    session?: Session;
    pendingPreferences?: DataRecord;
  }>([STORAGE_KEYS.session, STORAGE_KEYS.pendingPreferences]);
  const pending = pendingPreferences && typeof pendingPreferences === "object" ? pendingPreferences : {};
  const changes = { ...pending, ...(patch || {}) };
  if (!session) {
    if (Object.keys(changes).length) await writeLocal({ [STORAGE_KEYS.pendingPreferences]: changes });
    throw new Error("Sign in to sync settings");
  }
  const result = Object.keys(changes).length
    ? await apiRequest<PreferencesResult>("/api/preferences", {
        method: "PATCH",
        body: JSON.stringify(changes),
      }, true)
    : await apiRequest<PreferencesResult>("/api/preferences", {}, true);
  if (result.settings) await writeSync(result.settings);
  if (result.settings?.lookupCounts) {
    await writeLocal({ [STORAGE_KEYS.wordLookupCounts]: result.settings.lookupCounts });
  }
  await writeLocal({
    [STORAGE_KEYS.preferencesCache]: {
      userId: session.userId,
      settings: result.settings || {},
      updatedAt: result.updatedAt || null,
    },
    [STORAGE_KEYS.pendingPreferences]: {},
  });
  return result;
}
