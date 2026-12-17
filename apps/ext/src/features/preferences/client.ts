import {
  ALLOWED_PREFERENCE_KEYS,
  DEFAULT_PREFERENCES,
  resolvePreferences,
  resolveUiLanguage,
  sanitizePreferenceSettings,
  type DataRecord,
  type PreferenceSettings,
} from '@vocamori/shared';
import { requestRuntimeMessage } from '../../platform/messaging';
import { readSync, readSyncWithCallback, writeSync } from '../../platform/storage';

const defaults = { ...DEFAULT_PREFERENCES, uiLanguage: undefined };
type ChromePreferences = PreferenceSettings & { uiLanguage: NonNullable<PreferenceSettings['uiLanguage']> };

function browserLanguage() {
  return typeof navigator === 'undefined' ? 'en' : navigator.language;
}

function resolveChromePreferences(stored: DataRecord): ChromePreferences {
  const settings = resolvePreferences(stored);
  return { ...settings, uiLanguage: resolveUiLanguage(settings.uiLanguage, browserLanguage()) };
}

export async function readPreferences(): Promise<ChromePreferences> {
  return resolveChromePreferences(await readSync(defaults));
}

export function readPreferencesWithCallback(callback: (settings: ChromePreferences) => void) {
  readSyncWithCallback(defaults, (settings) => callback(resolveChromePreferences(settings)));
}

/** Project only changed fields, including the fallback for a removed value. */
export function changedPreferences(changes: Record<string, { newValue?: unknown }>): Partial<ChromePreferences> {
  const entries = Object.entries(changes).filter(([key]) => ALLOWED_PREFERENCE_KEYS.has(key));
  const resolved = resolveChromePreferences(Object.fromEntries(entries.map(([key, change]) => [key, change.newValue])));
  return Object.fromEntries(entries.map(([key]) => [key, resolved[key as keyof ChromePreferences]]));
}

export async function writePreferencePatch(patch: DataRecord): Promise<DataRecord> {
  const settings = sanitizePreferenceSettings(patch);
  if (!settings || !Object.keys(settings).length || 'recallSettings' in settings)
    throw new Error('Invalid preferences');
  await writeSync(settings);
  return settings;
}

export async function saveContentPreferences(patch: DataRecord): Promise<void> {
  const settings = await writePreferencePatch(patch);
  await requestRuntimeMessage({ type: 'sync-preferences', patch: settings });
}
