import { apiRequest } from "../../shared/api";
import { STORAGE_KEYS, readLocal, withSessionMutation, writeLocal, writeSync } from "../../shared/storage";
import type { DataRecord, Session } from "@lingora/shared";

export interface PreferencesResult extends DataRecord {
  settings?: DataRecord;
  updatedAt?: string | null;
}

let pendingSync: Promise<unknown> = Promise.resolve();

// Serialize deck changes with preference writes that could recreate an old deck.
export function withPreferencesSyncMutation<T>(operation: () => Promise<T>): Promise<T> {
  const result = pendingSync.catch(() => {}).then(operation);
  pendingSync = result;
  return result;
}

export async function syncPreferences(patch: DataRecord | null = null, expectedOwner?: string | null, shouldApply?: () => boolean): Promise<PreferencesResult> {
  const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
  if (expectedOwner !== undefined && (session?.userId || null) !== expectedOwner) throw new Error("Account changed");
  const ownerId = session?.userId;
  return withPreferencesSyncMutation(() => syncForOwner(ownerId, patch, shouldApply));
}

async function syncForOwner(ownerId: string | undefined, patch: DataRecord | null, shouldApply?: () => boolean): Promise<PreferencesResult> {
  const { changes, byOwner } = await withSessionMutation(async () => {
    const stored = await readLocal<{ session?: Session; pendingPreferences?: DataRecord; pendingPreferencesByOwner?: Record<string, DataRecord> }>(
      [STORAGE_KEYS.session, STORAGE_KEYS.pendingPreferences, STORAGE_KEYS.pendingPreferencesByOwner]);
    // This operation may have waited behind another account's network request.
    if ((stored.session?.userId || null) !== (ownerId || null)) throw new Error("Account changed");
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
    return { changes, byOwner };
  });
  if (!ownerId) throw new Error("Sign in to sync settings");
  const result = Object.keys(changes).length
    ? await apiRequest<PreferencesResult>("/api/preferences", {
        method: "PATCH",
        body: JSON.stringify(changes),
      }, true, undefined, ownerId)
    : await apiRequest<PreferencesResult>("/api/preferences", {}, true, undefined, ownerId);
  await withSessionMutation(async () => {
    if ((await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId !== ownerId) throw new Error("Account changed");
    if (shouldApply && !shouldApply()) {
      await writeLocal({ [STORAGE_KEYS.pendingPreferencesByOwner]: { ...byOwner, [ownerId]: {} } });
      return;
    }
    if (result.settings) {
      // Recall settings belong to the Web workspace and can exceed Chrome's
      // per-item sync quota. Keep them on the server, not in chrome.storage.sync.
      const { recallSettings: _recallSettings, ...extensionSettings } = result.settings;
      await writeSync(extensionSettings);
    }
    if (result.settings?.lookupCounts) await writeLocal({ [STORAGE_KEYS.wordLookupCounts]: result.settings.lookupCounts });
    await writeLocal({
      [STORAGE_KEYS.preferencesCache]: { userId: ownerId, settings: result.settings || {}, updatedAt: result.updatedAt || null },
      [STORAGE_KEYS.pendingPreferencesByOwner]: { ...byOwner, [ownerId]: {} },
    });
  });
  return result;
}
