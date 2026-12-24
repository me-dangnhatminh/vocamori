'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_PREFERENCES,
  readPreferenceSettings,
  resolveUiLanguage,
  sanitizePreferenceSettings,
  type UiLanguage,
  type UserPreferences,
} from '@vocamori/shared';

function cacheKey(owner: string) {
  return `lingora-preferences:${owner}`;
}

export function usePreferences({
  ownerId,
  getCurrentOwner,
  getAccessToken,
  onCloudChange,
}: {
  ownerId: string | undefined;
  getCurrentOwner: () => string | undefined;
  getAccessToken: () => Promise<string | null>;
  onCloudChange: (owner: string) => void;
}) {
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [uiLanguage, setUiLanguageState] = useState<UiLanguage>('en');
  const writes = useRef<Promise<void>>(Promise.resolve());
  const version = useRef(0);
  const pendingLanguage = useRef<{ owner: string; language: UiLanguage } | null>(null);
  const dependencies = useRef({ getCurrentOwner, getAccessToken, onCloudChange });
  dependencies.current = { getCurrentOwner, getAccessToken, onCloudChange };

  const applyUiLanguage = useCallback((language: UiLanguage) => {
    setUiLanguageState(language);
    document.documentElement.lang = language;
    try {
      window.localStorage.setItem('lingora-ui-language', language);
    } catch {}
  }, []);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem('lingora-ui-language');
    } catch {}
    applyUiLanguage(resolveUiLanguage(saved, navigator.language));
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage || event.key !== 'lingora-ui-language') return;
      const language = resolveUiLanguage(event.newValue, navigator.language);
      setUiLanguageState(language);
      document.documentElement.lang = language;
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [applyUiLanguage]);

  useEffect(() => {
    const controller = new AbortController();
    pendingLanguage.current = null;
    setPreferences(DEFAULT_PREFERENCES);
    if (!ownerId) return;
    const owner = ownerId;
    const stillCurrent = () => !controller.signal.aborted && dependencies.current.getCurrentOwner() === owner;
    const applyStoredLanguage = (language?: UiLanguage) => {
      if (language && pendingLanguage.current?.owner !== owner) applyUiLanguage(language);
    };
    try {
      const cached = readPreferenceSettings(JSON.parse(window.localStorage.getItem(cacheKey(owner)) || '{}'));
      setPreferences({ ...DEFAULT_PREFERENCES, ...cached });
      applyStoredLanguage(cached.uiLanguage);
    } catch {
      /* Storage may be unavailable. */
    }

    // A focus read can supersede a slower initial read. Establish the full account snapshot once.
    let loaded = false;
    function refresh(focus = false) {
      const readVersion = ++version.current;
      void (async () => {
        if (focus) await writes.current.catch(() => {});
        const token = await dependencies.current.getAccessToken();
        if (!token || !stillCurrent() || readVersion !== version.current) return;
        const response = await fetch('/api/preferences', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok) return;
        const result = (await response.json()) as { settings?: unknown };
        if (!stillCurrent() || readVersion !== version.current) return;
        const settings = readPreferenceSettings(result.settings);
        if (focus && loaded) {
          setPreferences((previous) => ({
            ...previous,
            activeDeck: settings.activeDeck ?? DEFAULT_PREFERENCES.activeDeck,
            voiceEngine: settings.voiceEngine ?? DEFAULT_PREFERENCES.voiceEngine,
            pronunciationAccent: settings.pronunciationAccent ?? DEFAULT_PREFERENCES.pronunciationAccent,
            speechRate: settings.speechRate ?? DEFAULT_PREFERENCES.speechRate,
          }));
        } else {
          loaded = true;
          setPreferences({ ...DEFAULT_PREFERENCES, ...settings });
          try {
            window.localStorage.setItem(cacheKey(owner), JSON.stringify(settings));
          } catch {}
        }
        applyStoredLanguage(settings.uiLanguage);
      })().catch(() => {});
    }

    const onFocus = () => refresh(true);
    refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', onFocus);
    };
  }, [applyUiLanguage, ownerId]);

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const clean = sanitizePreferenceSettings(patch);
      if (!ownerId || !clean || !Object.keys(clean).length) throw new Error('Invalid preferences');
      const owner = ownerId;
      const optimistic = readPreferenceSettings(clean);
      version.current++;
      setPreferences((previous) => ({ ...previous, ...optimistic }));
      const operation = writes.current
        .catch(() => {})
        .then(async () => {
          if (dependencies.current.getCurrentOwner() !== owner) throw new Error('Account changed.');
          const token = await dependencies.current.getAccessToken();
          if (!token) throw new Error('Sign in again to save preferences.');
          if (dependencies.current.getCurrentOwner() !== owner) throw new Error('Account changed.');
          const response = await fetch('/api/preferences', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(clean),
          });
          const result = (await response.json()) as { settings?: unknown; error?: string };
          if (!response.ok) throw new Error(result.error || 'Unable to save preferences.');
          if (dependencies.current.getCurrentOwner() !== owner) throw new Error('Account changed.');
          if (result.settings) {
            try {
              window.localStorage.setItem(cacheKey(owner), JSON.stringify(readPreferenceSettings(result.settings)));
            } catch {}
          }
          dependencies.current.onCloudChange(owner);
        });
      writes.current = operation;
      return operation;
    },
    [ownerId],
  );

  const setUiLanguage = useCallback(
    async (language: UiLanguage) => {
      applyUiLanguage(language);
      if (!ownerId) return;
      const change = { owner: ownerId, language };
      pendingLanguage.current = change;
      await updatePreferences({ uiLanguage: language });
      if (pendingLanguage.current === change) pendingLanguage.current = null;
    },
    [applyUiLanguage, ownerId, updatePreferences],
  );

  return { preferences, uiLanguage, updatePreferences, setUiLanguage };
}
