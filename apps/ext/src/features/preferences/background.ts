import { apiRequest } from '../auth/session';
import {
  STORAGE_KEYS,
  readLocal,
  removeSync,
  withSessionMutation,
  writeLocal,
  writeSync,
} from '../../platform/storage';
import {
  DEFAULT_PREFERENCES,
  isRecord,
  readPreferenceSettings,
  sanitizePreferenceSettings,
  type DataRecord,
  type Session,
} from '@vocamori/shared';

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

export async function syncPreferences(
  patch: DataRecord | null = null,
  expectedOwner?: string | null,
  shouldApply?: () => boolean,
): Promise<PreferencesResult> {
  const clean = patch === null ? null : sanitizePreferenceSettings(patch);
  if (patch !== null && (!clean || !Object.keys(clean).length)) throw new Error('Invalid preferences');
  const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
  if (expectedOwner !== undefined && (session?.userId || null) !== expectedOwner) throw new Error('Account changed');
  const ownerId = session?.userId;
  return withPreferencesSyncMutation(() => syncForOwner(ownerId, clean, shouldApply));
}

async function syncForOwner(
  ownerId: string | undefined,
  patch: DataRecord | null,
  shouldApply?: () => boolean,
): Promise<PreferencesResult> {
  const { changes, byOwner } = await withSessionMutation(async () => {
    const stored = await readLocal<{
      session?: Session;
      pendingPreferences?: DataRecord;
      pendingPreferencesByOwner?: Record<string, DataRecord>;
      preferencesOwner?: string;
      preferencesCache?: { userId: string; settings: DataRecord };
    }>([
      STORAGE_KEYS.session,
      STORAGE_KEYS.pendingPreferences,
      STORAGE_KEYS.pendingPreferencesByOwner,
      STORAGE_KEYS.preferencesOwner,
      STORAGE_KEYS.preferencesCache,
    ]);
    // This operation may have waited behind another account's network request.
    if ((stored.session?.userId || null) !== (ownerId || null)) throw new Error('Account changed');
    const legacy = readPreferenceSettings(stored.pendingPreferences);
    if (!ownerId) {
      const changes = { ...legacy, ...(patch || {}) };
      if (Object.keys(changes).length) await writeLocal({ [STORAGE_KEYS.pendingPreferences]: changes });
      throw new Error('Sign in to sync settings');
    }
    const byOwner = isRecord(stored.pendingPreferencesByOwner) ? stored.pendingPreferencesByOwner : {};
    const changes = { ...legacy, ...readPreferenceSettings(byOwner[ownerId]), ...(patch || {}) };
    const projectionOwner = stored.preferencesOwner ?? stored.preferencesCache?.userId;
    if (projectionOwner && projectionOwner !== ownerId) {
      const { recallSettings: _recallSettings, uiLanguage, ...settings } = readPreferenceSettings(changes);
      await writeSync({ ...DEFAULT_PREFERENCES, ...settings, ...(uiLanguage ? { uiLanguage } : {}) });
      if (!uiLanguage) await removeSync('uiLanguage');
      await writeLocal({
        [STORAGE_KEYS.preferencesOwner]: ownerId,
        [STORAGE_KEYS.wordLookupCounts]: settings.lookupCounts ?? {},
      });
    }
    if (Object.keys(changes).length) {
      await writeLocal({
        [STORAGE_KEYS.pendingPreferences]: {},
        [STORAGE_KEYS.pendingPreferencesByOwner]: { ...byOwner, [ownerId]: changes },
      });
    }
    return { changes, byOwner };
  });
  if (!ownerId) throw new Error('Sign in to sync settings');
  const result = Object.keys(changes).length
    ? await apiRequest<PreferencesResult>(
        '/api/preferences',
        {
          method: 'PATCH',
          body: JSON.stringify(changes),
        },
        true,
        undefined,
        ownerId,
      )
    : await apiRequest<PreferencesResult>('/api/preferences', {}, true, undefined, ownerId);
  await withSessionMutation(async () => {
    if ((await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session?.userId !== ownerId)
      throw new Error('Account changed');
    if (shouldApply && !shouldApply()) {
      await writeLocal({ [STORAGE_KEYS.pendingPreferencesByOwner]: { ...byOwner, [ownerId]: {} } });
      return;
    }
    if (result.settings) {
      // Recall settings belong to the Web workspace and can exceed Chrome's
      // per-item sync quota. Keep them on the server, not in chrome.storage.sync.
      const { recallSettings: _recallSettings, ...extensionSettings } = readPreferenceSettings(result.settings);
      await writeSync(extensionSettings);
    }
    if (result.settings?.lookupCounts)
      await writeLocal({ [STORAGE_KEYS.wordLookupCounts]: result.settings.lookupCounts });
    await writeLocal({
      [STORAGE_KEYS.preferencesOwner]: ownerId,
      [STORAGE_KEYS.preferencesCache]: {
        userId: ownerId,
        settings: result.settings || {},
        updatedAt: result.updatedAt || null,
      },
      [STORAGE_KEYS.pendingPreferencesByOwner]: { ...byOwner, [ownerId]: {} },
    });
  });
  return result;
}

const WEB_CONTENT_PREFERENCES = new Set(['pronunciationAccent', 'knownWords']);
const YOUTUBE_CONTENT_PREFERENCES = new Set([
  'subtitleMode',
  'subtitleSpeed',
  'autoPauseSubtitle',
  'youtubeDictationBoxes',
  'youtubeDictationStrict',
  'youtubeDictationSound',
  'youtubeDictationTranslation',
  'youtubeDictationVolume',
  'youtubeGuide',
  'youtubeInk',
  'youtubeSpeakingWait',
  'youtubeAnchor',
  'youtubeTheme',
  'youtubeOverlay',
  'subtitleFontSize',
  'youtubePause',
  'youtubeHover',
  'youtubeBuffer',
  'youtubeHighlights',
  'youtubeDisplay',
  'youtubePhrases',
  'youtubeForms',
]);

export async function handlePreferenceSync(
  message: DataRecord,
  surface: 'panel' | 'web' | 'youtube',
): Promise<DataRecord> {
  const patch = message.patch;
  if (patch !== undefined && !isRecord(patch)) throw new Error('Invalid preferences');
  if (surface === 'panel') return syncPreferences(patch ?? null);
  if (
    !patch ||
    Object.keys(patch).some(
      (key) => !WEB_CONTENT_PREFERENCES.has(key) && !(surface === 'youtube' && YOUTUBE_CONTENT_PREFERENCES.has(key)),
    )
  ) {
    throw new Error('Unsupported preferences');
  }
  await syncPreferences(patch);
  return { ok: true };
}
