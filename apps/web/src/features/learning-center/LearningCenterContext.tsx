"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { sanitizePreferenceSettings, type Session } from "@lingora/shared";
import { parseStoredSession, sessionNeedsRefresh, shouldClearStoredSession } from "./session";

interface LearningCenterUser {
  id: string;
  email: string;
}

export interface UserPreferencesState {
  sourceLanguage: string; targetLanguage: string; translationEngine: string; captionEngine: string;
  pronunciationAccent: "US" | "UK"; subtitleMode: "bilingual" | "multilingual" | "original" | "target" | "blur";
  subtitleSpeed: number; subtitleSecondaryLanguage: string; subtitleFontSize: "sm" | "md" | "lg";
  autoPauseSubtitle: boolean; activeDeck: string;
}
const DEFAULT_PREFERENCES: UserPreferencesState = { sourceLanguage: "en", targetLanguage: "vi", translationEngine: "google", captionEngine: "google", pronunciationAccent: "US", subtitleMode: "bilingual", subtitleSpeed: 1, subtitleSecondaryLanguage: "ja", subtitleFontSize: "md", autoPauseSubtitle: false, activeDeck: "My words" };

interface LearningCenterContextValue {
  user: LearningCenterUser | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
  preferences: UserPreferencesState;
  updatePreferences: (patch: Partial<UserPreferencesState>) => Promise<void>;
}

const LearningCenterContext = createContext<LearningCenterContextValue | null>(null);
const SESSION_STORAGE_KEY = "lingora-session";

export function LearningCenterProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [user, setUser] = useState<LearningCenterUser | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [preferences, setPreferences] = useState<UserPreferencesState>(DEFAULT_PREFERENCES);
  const preferenceWrites = useRef<Promise<void>>(Promise.resolve());
  const preferenceVersion = useRef(0);
  const ownerRef = useRef<string | undefined>(undefined);
  ownerRef.current = user?.id;

  useEffect(() => {
    let active = true;
    void (async () => {
      let restored: Session | null = null;
      try {
        restored = parseStoredSession(window.localStorage.getItem(SESSION_STORAGE_KEY));
        if (restored) {
          try {
            const response = await fetch("/api/auth/session", {
              method: "POST", headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: "refresh", refreshToken: restored.refreshToken }),
            });
            if (response.ok) {
              const result = (await response.json()) as { session?: Session };
              restored = result.session ?? restored;
            } else if (shouldClearStoredSession(response.status)) {
              restored = null;
            }
          } catch { /* Preserve the stored session for a later retry. */ }
        }
        if (active && restored) {
          setSession(restored);
          setUser({ id: restored.userId, email: restored.email || "" });
          window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(restored));
        } else if (active) {
          window.localStorage.removeItem(SESSION_STORAGE_KEY);
        }
      } catch {
        // Storage can be unavailable; do not treat that as an expired session.
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => { active = false; };
  }, []);

  async function authenticate(
    action: "sign-in" | "sign-up",
    email: string,
    password: string,
  ): Promise<boolean> {
    const response = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, email, password }),
    });
    const result = (await response.json()) as {
      session?: Session;
      error?: string;
      confirmationRequired?: boolean;
    };
    if (!response.ok || !result.session) {
      if (result.confirmationRequired) return false;
      throw new Error(result.error ?? `Unable to ${action === "sign-up" ? "create account" : "sign in"}`);
    }
    setSession(result.session);
    setUser({ id: result.session.userId, email: result.session.email ?? email });
    try { window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(result.session)); } catch {}
    return true;
  }

  async function signIn(email: string, password: string): Promise<void> {
    await authenticate("sign-in", email, password);
  }

  async function signUp(email: string, password: string): Promise<boolean> {
    return authenticate("sign-up", email, password);
  }

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    if (!session) return null;
    if (!sessionNeedsRefresh(session)) return session.accessToken;
    let response: Response;
    try {
      response = await fetch("/api/auth/session", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "refresh", refreshToken: session.refreshToken }),
      });
    } catch {
      throw new Error("Connection unavailable. Please try again.");
    }
    if (!response.ok) {
      if (shouldClearStoredSession(response.status)) {
        setSession(null);
        setUser(null);
        try { window.localStorage.removeItem(SESSION_STORAGE_KEY); } catch {}
        return null;
      }
      throw new Error("Connection unavailable. Please try again.");
    }
    const result = (await response.json()) as { session?: Session };
    if (!result.session) return null;
    setSession(result.session);
    setUser({ id: result.session.userId, email: result.session.email || "" });
    try { window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(result.session)); } catch {}
    return result.session.accessToken;
  }, [session]);

  const tokenRef = useRef(getAccessToken);
  tokenRef.current = getAccessToken;
  useEffect(() => {
    let active = true;
    const userId = user?.id;
    setPreferences(DEFAULT_PREFERENCES);
    if (!userId) return () => { active = false; };
    const key = `lingora-preferences:${userId}`;
    const version = preferenceVersion.current;
    try {
      const cached = sanitizePreferenceSettings(JSON.parse(window.localStorage.getItem(key) || "{}"));
      if (cached) setPreferences({ ...DEFAULT_PREFERENCES, ...cached });
    } catch { /* Fall back to defaults. */ }
    void (async () => {
      const token = await tokenRef.current();
      if (!token) return;
      const response = await fetch("/api/preferences", { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) return;
      const result = await response.json() as { settings?: unknown };
      const settings = sanitizePreferenceSettings(result.settings);
      if (!active || !settings || version !== preferenceVersion.current) return;
      setPreferences({ ...DEFAULT_PREFERENCES, ...settings });
      try { window.localStorage.setItem(key, JSON.stringify(settings)); } catch {}
    })().catch(() => {});
    return () => { active = false; };
  }, [user?.id]);

  const updatePreferences = useCallback(async (patch: Partial<UserPreferencesState>) => {
    const owner = user?.id;
    const clean = sanitizePreferenceSettings(patch);
    if (!owner || !clean || !Object.keys(clean).length) throw new Error("Invalid preferences");
    preferenceVersion.current++;
    setPreferences(previous => ({ ...previous, ...clean }));
    const operation = preferenceWrites.current.catch(() => {}).then(async () => {
      if (ownerRef.current !== owner) throw new Error("Account changed.");
      const token = await tokenRef.current();
      if (!token) throw new Error("Sign in again to save preferences.");
      if (ownerRef.current !== owner) throw new Error("Account changed.");
      const response = await fetch("/api/preferences", { method: "PATCH", headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(clean) });
      const result = await response.json() as { settings?: unknown; error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to save preferences.");
      const settings = sanitizePreferenceSettings(result.settings);
      if (settings) try { window.localStorage.setItem(`lingora-preferences:${owner}`, JSON.stringify(settings)); } catch {}
    });
    preferenceWrites.current = operation;
    return operation;
  }, [user?.id]);

  async function signOut(): Promise<void> {
    const previousSession = session;
    setSession(null);
    setUser(null);
    try { window.localStorage.removeItem(SESSION_STORAGE_KEY); } catch {}
    if (previousSession) {
      try {
        await fetch("/api/auth/session", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "sign-out", accessToken: previousSession.accessToken,
            refreshToken: previousSession.refreshToken }),
        });
      } catch { /* Local sign-out is complete even if the remote session expired. */ }
    }
  }

  const value = useMemo(
    () => ({
      user,
      ready,
      signIn,
      signUp,
      signOut,
      getAccessToken,
      preferences,
      updatePreferences,
    }),
    [getAccessToken, preferences, ready, session, updatePreferences, user],
  );

  return <LearningCenterContext.Provider value={value}>{children}</LearningCenterContext.Provider>;
}

export function useLearningCenter(): LearningCenterContextValue {
  const context = useContext(LearningCenterContext);
  if (!context) {
    throw new Error("useLearningCenter must be used within LearningCenterProvider");
  }
  return context;
}
