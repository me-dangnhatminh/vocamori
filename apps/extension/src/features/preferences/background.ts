import { apiRequest } from "../../shared/api";
import { STORAGE_KEYS, readLocal, writeLocal, writeSync } from "../../shared/storage";
import type { DataRecord, Session } from "@lingora/shared";

export interface PreferencesResult extends DataRecord {
  settings?: DataRecord;
  updatedAt?: string | null;
}

let pendingSync: Promise<unknown> = Promise.resolve();

export async function syncPreferences(patch: DataRecord | null = null): Promise<PreferencesResult> {
  const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
  const ownerId = session?.userId;
  const operation = pendingSync.catch(() => {}).then(() => syncForOwner(ownerId, patch));
  pendingSync = operation;
  return operation;
}

async function syncForOwner(ownerId: string | undefined, patch: DataRecord | null): Promise<PreferencesResult> {
  const stored = await readLocal<{ session?: Session; pendingPreferences?: DataRecord; pendingPreferencesByOwner?: Record<string, DataRecord> }>(
    [STORAGE_KEYS.session, STORAGE_KEYS.pendingPreferences, STORAGE_KEYS.pendingPreferencesByOwner]);
  const legacy = stored.pendingPreferences && typeof stored.pendingPreferences === "object" ? stored.pendingPreferences : {};
  if (!ownerId) {
    const changes = { ...legacy, ...(patch || {}) };
    if (Object.keys(changes).length) await writeLocal({ [STORAGE_KEYS.pendingPreferences]: changes });
    throw new Error("Sign in to sync settings");
  }
  const byOwner = stored.pendingPreferencesByOwner && typeof stored.pendingPreferencesByOwner === "object" ? stored.pendingPreferencesByOwner : {};
  const changes = { ...legacy, ...(byOwner[ownerId] || {}), ...(patch || {}) };
  if (Object.keys(changes).length) {
    await writeLocal({ [STORAGE_KEYS.pendingPreferences]: {}, [STORAGE_KEYS.pendingPreferencesByOwner]: { ...byOwner, [ownerId]: changes } });
  }
  if (stored.session?.userId !== ownerId) throw new Error("Account changed");
  const result = Object.keys(changes).length
    ? await apiRequest<PreferencesResult>("/api/preferences", {
        method: "PATCH",
        body: JSON.stringify(changes),
      }, true, undefined, ownerId)
    : await apiRequest<PreferencesResult>("/api/preferences", {}, true, undefined, ownerId);
  if ((await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId !== ownerId) throw new Error("Account changed");
  if (result.settings) await writeSync(result.settings);
  if (result.settings?.lookupCounts) {
    await writeLocal({ [STORAGE_KEYS.wordLookupCounts]: result.settings.lookupCounts });
  }
  await writeLocal({
    [STORAGE_KEYS.preferencesCache]: {
      userId: ownerId,
      settings: result.settings || {},
      updatedAt: result.updatedAt || null,
    },
    [STORAGE_KEYS.pendingPreferencesByOwner]: { ...byOwner, [ownerId]: {} },
  });
  return result;
}
