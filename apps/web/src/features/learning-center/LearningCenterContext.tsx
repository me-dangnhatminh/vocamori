"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { resolveUiLanguage, sanitizePreferenceSettings, sessionIdFromAccessToken, t, translateFixedUi, type Session, type UiLanguage } from "@lingora/shared";
import { parseStoredSession, sessionNeedsRefresh } from "./session";
import { refreshStandaloneSession } from "./standalone-session";
import { isExtensionSignOut, requestExtensionSession } from "./extension-session";
import { clearExtensionSignOut, flushExtensionSignOuts, queueExtensionSignOut } from "./pending-extension-signout";

interface LearningCenterUser {
  id: string;
  email: string;
}

export interface UserPreferencesState {
  sourceLanguage: string; targetLanguage: string; translationEngine: string; captionEngine: string; siliconflowModel: string;
  pronunciationAccent: "US" | "UK"; subtitleMode: "bilingual" | "multilingual" | "original" | "target" | "blur";
  subtitleSpeed: number; subtitleSecondaryLanguage: string; subtitleFontSize: "sm" | "md" | "lg";
  autoPauseSubtitle: boolean; activeDeck: string;
  uiLanguage?: UiLanguage;
}
const DEFAULT_PREFERENCES: UserPreferencesState = { sourceLanguage: "en", targetLanguage: "vi", translationEngine: "google", captionEngine: "google", siliconflowModel: "", pronunciationAccent: "US", subtitleMode: "bilingual", subtitleSpeed: 1, subtitleSecondaryLanguage: "ja", subtitleFontSize: "md", autoPauseSubtitle: false, activeDeck: "My words" };

interface LearningCenterContextValue {
  user: LearningCenterUser | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  signingOut: boolean;
  getAccessToken: () => Promise<string | null>;
  preferences: UserPreferencesState;
  updatePreferences: (patch: Partial<UserPreferencesState>) => Promise<void>;
  extensionAccount: { userId: string; email: string } | null;
  continueWithExtension: () => Promise<void>;
  uiLanguage: UiLanguage;
  setUiLanguage: (language: UiLanguage) => Promise<void>;
}

const LearningCenterContext = createContext<LearningCenterContextValue | null>(null);
const SESSION_STORAGE_KEY = "lingora-session";
const LINKED_USER_KEY = "lingora-extension-linked-user";
const WEB_RECOVERY_USER_KEY = "lingora-web-recovery-user";

export function LearningCenterProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [user, setUser] = useState<LearningCenterUser | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const signingOutRef = useRef(false);
  const [preferences, setPreferences] = useState<UserPreferencesState>(DEFAULT_PREFERENCES);
  const [uiLanguage, setUiLanguageState] = useState<UiLanguage>("en");
  const [extensionAccount, setExtensionAccount] = useState<{ userId: string; email: string } | null>(null);
  const [bridgeConflict, setBridgeConflict] = useState<string | null>(null);
  const [localWordCount, setLocalWordCount] = useState(0);
  const [bridgeError, setBridgeError] = useState("");
  const [webRecoveryAvailable, setWebRecoveryAvailable] = useState(false);
  const linkedUser = useRef<string | null>(null);
  const bridgeAvailable = useRef(false);
  const sessionEpoch = useRef(0);
  const standaloneRefresh = useRef<Promise<Session | null> | null>(null);
  const preferenceWrites = useRef<Promise<void>>(Promise.resolve());
  const preferenceVersion = useRef(0);
  const ownerRef = useRef<string | undefined>(undefined);
  const sessionRef = useRef<Session | null>(null);
  ownerRef.current = signingOutRef.current ? undefined : user?.id;
  sessionRef.current = session;

  const applyUiLanguage = useCallback((language: UiLanguage) => {
    setUiLanguageState(language);
    document.documentElement.lang = language;
    try { window.localStorage.setItem("lingora-ui-language", language); } catch {}
  }, []);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = window.localStorage.getItem("lingora-ui-language"); } catch {}
    applyUiLanguage(resolveUiLanguage(saved, navigator.language));
  }, [applyUiLanguage]);

  const storeSession = useCallback((value: Session, persist = true) => {
    sessionRef.current = value;
    setSession(value);
    setUser({ id: value.userId, email: value.email || "" });
    if (persist) try { window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(value)); } catch {}
  }, []);

  const linkSession = useCallback((value: Session, count = 0) => {
    linkedUser.current = value.userId;
    try { window.localStorage.setItem(LINKED_USER_KEY, value.userId); } catch {}
    setExtensionAccount({ userId: value.userId, email: value.email || "" });
    setBridgeConflict(null);
    setLocalWordCount(count);
    storeSession(value);
  }, [storeSession]);

  const adoptWebSession = useCallback(async (value: Session, replace = false): Promise<Session> => {
    const epoch = sessionEpoch.current;
    const result = await requestExtensionSession("bridge-adopt-session", { session: value, replace });
    if (epoch !== sessionEpoch.current) return value;
    if (result?.conflict) { setBridgeConflict(result.email || "another account"); return value; }
    if (result?.session) {
      if (replace) try { if (window.localStorage.getItem(WEB_RECOVERY_USER_KEY) === value.userId) window.localStorage.removeItem(WEB_RECOVERY_USER_KEY); } catch {}
      setWebRecoveryAvailable(false);
      linkSession(result.session, result.localWordCount || 0);
      return result.session;
    }
    return value;
  }, [linkSession]);

  useEffect(() => {
    let active = true;
    const epoch = sessionEpoch.current;
    void (async () => {
      let restored: Session | null = null;
      try {
        restored = parseStoredSession(window.localStorage.getItem(SESSION_STORAGE_KEY));
        const initiallyLinked = window.localStorage.getItem(LINKED_USER_KEY);
        if (restored && !sessionNeedsRefresh(restored)) {
          if (initiallyLinked === restored.userId) linkedUser.current = restored.userId;
          storeSession(restored, false);
          setReady(true);
        }
        let status = await requestExtensionSession("bridge-status");
        if (!active || epoch !== sessionEpoch.current) return;
        if (status && !status.error) status = await flushExtensionSignOuts(window.localStorage, status, requestExtensionSession);
        if (!active || epoch !== sessionEpoch.current) return;
        bridgeAvailable.current = Boolean(status && !status.error);
        const previouslyLinked = window.localStorage.getItem(LINKED_USER_KEY);
        if (status?.userId) setExtensionAccount({ userId: status.userId, email: status.email || "" });
        if (restored && previouslyLinked === restored.userId && status?.signedOutUserIds?.includes(restored.userId)) {
          restored = null;
          linkedUser.current = null;
          sessionRef.current = null;
          setSession(null);
          setUser(null);
          window.localStorage.removeItem(LINKED_USER_KEY);
        }
        if (restored && previouslyLinked === restored.userId && (!status || status.error)) {
          // Preserve refresh ownership while the linked Extension is unavailable.
          linkedUser.current = restored.userId;
        }
        if (restored && status?.userId === restored.userId) {
          if (window.localStorage.getItem(WEB_RECOVERY_USER_KEY) === restored.userId) {
            restored = await adoptWebSession(restored, true);
          } else {
            linkedUser.current = restored.userId;
            const result = await requestExtensionSession("bridge-get-session", { userId: restored.userId });
            if (!active || epoch !== sessionEpoch.current) return;
            if (result?.session) { restored = result.session; linkSession(restored, status.localWordCount || 0); }
          }
          if (!active) return;
        } else if (restored && status && !status.error && !status.userId) {
          restored = await adoptWebSession(restored);
          if (!active) return;
        } else if (restored && status?.userId && status.userId !== restored.userId) {
          setBridgeConflict(status.email || "another account");
        }
        if (restored && !linkedUser.current && sessionNeedsRefresh(restored)) {
          try { restored = await refreshStandaloneSession(window.localStorage, restored, fetch, navigator.locks); }
          catch { /* Preserve the stored session for a later retry. */ }
        }
        if (epoch !== sessionEpoch.current) return;
        if (active && restored) {
          storeSession(restored, false);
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
  }, [adoptWebSession, linkSession, storeSession]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const owner = linkedUser.current;
      const current = sessionRef.current;
      if (!owner || !isExtensionSignOut(event, owner, current?.accessToken)) return;
      sessionEpoch.current++;
      ownerRef.current = undefined;
      linkedUser.current = null;
      sessionRef.current = null;
      setSession(null); setUser(null); setExtensionAccount(null); setLocalWordCount(0);
      try {
        const stored = parseStoredSession(window.localStorage.getItem(SESSION_STORAGE_KEY));
        const currentId = sessionIdFromAccessToken(current?.accessToken);
        const storedId = sessionIdFromAccessToken(stored?.accessToken);
        if (!stored || (currentId ? currentId === storedId : stored.refreshToken === current?.refreshToken)) {
          window.localStorage.removeItem(SESSION_STORAGE_KEY);
          window.localStorage.removeItem(LINKED_USER_KEY);
        }
      } catch {}
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      if (event.key === "lingora-ui-language") {
        const language = resolveUiLanguage(event.newValue, navigator.language);
        setUiLanguageState(language);
        document.documentElement.lang = language;
        return;
      }
      if (event.key !== SESSION_STORAGE_KEY || event.newValue !== null) return;
      const previous = parseStoredSession(event.oldValue);
      const current = sessionRef.current;
      if (!previous || !current || previous.userId !== current.userId) return;
      const previousId = sessionIdFromAccessToken(previous.accessToken);
      const currentId = sessionIdFromAccessToken(current.accessToken);
      if (previousId ? previousId !== currentId : previous.refreshToken !== current.refreshToken) return;
      sessionEpoch.current++;
      ownerRef.current = undefined;
      linkedUser.current = null;
      sessionRef.current = null;
      setSession(null); setUser(null); setExtensionAccount(null); setLocalWordCount(0);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    let checking = false;
    const reconnect = () => {
      if (checking) return;
      checking = true;
      const epoch = sessionEpoch.current;
      void (async () => {
        let status = await requestExtensionSession("bridge-status");
        if (!active || epoch !== sessionEpoch.current) return;
        if (status && !status.error) {
          try { status = await flushExtensionSignOuts(window.localStorage, status, requestExtensionSession); } catch { status = null; }
        }
        if (!active || epoch !== sessionEpoch.current) return;
        bridgeAvailable.current = Boolean(status && !status.error);
        if (!status || status.error) return;
        const current = sessionRef.current;
        if (status.userId) setExtensionAccount({ userId: status.userId, email: status.email || "" });
        else setExtensionAccount(null);
        if (!current) return;
        if (linkedUser.current === current.userId && status.signedOutUserIds?.includes(current.userId)) {
          sessionEpoch.current++;
          ownerRef.current = undefined;
          linkedUser.current = null;
          setSession(null); setUser(null); setLocalWordCount(0);
          try { window.localStorage.removeItem(SESSION_STORAGE_KEY); window.localStorage.removeItem(LINKED_USER_KEY); } catch {}
          return;
        }
        if (status.userId && status.userId !== current.userId) {
          setBridgeConflict(status.email || "another account");
          return;
        }
        if (status.userId === current.userId) {
          if (window.localStorage.getItem(WEB_RECOVERY_USER_KEY) === current.userId) {
            await adoptWebSession(current, true);
          } else {
            const result = await requestExtensionSession("bridge-get-session", { userId: current.userId });
            if (active && epoch === sessionEpoch.current && result?.session) linkSession(result.session, status.localWordCount || 0);
          }
        } else {
          await adoptWebSession(current);
        }
      })().catch(() => {}).finally(() => { checking = false; });
    };
    window.addEventListener("focus", reconnect);
    return () => { active = false; window.removeEventListener("focus", reconnect); };
  }, [ready, adoptWebSession, linkSession]);

  async function authenticate(
    action: "sign-in" | "sign-up",
    email: string,
    password: string,
  ): Promise<boolean> {
    const epoch = ++sessionEpoch.current;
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
    if (epoch !== sessionEpoch.current) throw new Error("Account changed.");
    linkedUser.current = null;
    try { window.localStorage.removeItem(LINKED_USER_KEY); } catch {}
    storeSession(result.session);
    let recovering = false;
    try {
      const owner = window.localStorage.getItem(WEB_RECOVERY_USER_KEY);
      recovering = owner === result.session.userId;
      if (owner && !recovering) window.localStorage.removeItem(WEB_RECOVERY_USER_KEY);
    } catch {}
    if (bridgeAvailable.current) await adoptWebSession(result.session, recovering);
    return true;
  }

  async function signIn(email: string, password: string): Promise<void> {
    await authenticate("sign-in", email, password);
  }

  async function signUp(email: string, password: string): Promise<boolean> {
    return authenticate("sign-up", email, password);
  }

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    if (!session || signingOutRef.current || sessionRef.current !== session) return null;
    const epoch = sessionEpoch.current;
    if (linkedUser.current === session.userId) {
      // An unexpired access token remains usable while the bridge is unavailable.
      if (!bridgeAvailable.current && !sessionNeedsRefresh(session)) return session.accessToken;
      if (sessionNeedsRefresh(session)) {
        const status = await requestExtensionSession("bridge-status");
        if (epoch !== sessionEpoch.current) throw new Error("Account changed.");
        if (!status || status.error) {
          bridgeAvailable.current = false;
          setWebRecoveryAvailable(true);
          setBridgeError("Extension unavailable. Reconnect or sign in again on Web.");
          throw new Error("Extension unavailable. Reconnect or sign in again on Web.");
        }
        if (status.signedOutUserIds?.includes(session.userId)) {
          sessionEpoch.current++;
          linkedUser.current = null;
          sessionRef.current = null;
          ownerRef.current = undefined;
          setSession(null); setUser(null);
          try {
            const stored = parseStoredSession(window.localStorage.getItem(SESSION_STORAGE_KEY));
            if (stored?.refreshToken === session.refreshToken) {
              window.localStorage.removeItem(SESSION_STORAGE_KEY);
              window.localStorage.removeItem(LINKED_USER_KEY);
            }
          } catch {}
          return null;
        }
        if (!status.userId) {
          setWebRecoveryAvailable(true);
          setBridgeError("Extension unavailable. Reconnect or sign in again on Web.");
          throw new Error("Extension unavailable. Reconnect or sign in again on Web.");
        }
        if (status.userId !== session.userId) {
          setBridgeConflict(status.email || "another account");
          throw new Error("Account changed.");
        }
        bridgeAvailable.current = true;
      }
      const result = await requestExtensionSession("bridge-get-session", { userId: session.userId });
      if (epoch !== sessionEpoch.current) throw new Error("Account changed.");
      if (result?.session) {
        if (result.session.accessToken !== session.accessToken || result.session.refreshToken !== session.refreshToken) storeSession(result.session);
        return result.session.accessToken;
      }
      const expiredExtensionSession = result?.error === "Session expired" || result?.error === "Sign in required";
      if (result?.error && result.error !== "Extension unavailable" && !expiredExtensionSession) throw new Error(result.error);
      if (!expiredExtensionSession && !sessionNeedsRefresh(session)) return session.accessToken;
      setWebRecoveryAvailable(true);
      setBridgeError("Extension unavailable. Reconnect or sign in again on Web.");
      throw new Error("Extension unavailable. Reconnect or sign in again on Web.");
    }
    if (!sessionNeedsRefresh(session)) return session.accessToken;
    if (!standaloneRefresh.current) {
      standaloneRefresh.current = refreshStandaloneSession(window.localStorage, session, fetch, navigator.locks)
        .finally(() => { standaloneRefresh.current = null; });
    }
    const refreshed = await standaloneRefresh.current;
    if (epoch !== sessionEpoch.current) throw new Error("Account changed.");
    if (!refreshed) {
      sessionRef.current = null;
      setSession(null);
      setUser(null);
      return null;
    }
    storeSession(refreshed, false);
    return refreshed.accessToken;
  }, [session, storeSession]);

  async function continueWithExtension(): Promise<void> {
    if (!extensionAccount) throw new Error("Extension account unavailable.");
    const epoch = ++sessionEpoch.current;
    const result = await requestExtensionSession("bridge-get-session", { userId: extensionAccount.userId });
    if (epoch !== sessionEpoch.current) throw new Error("Account changed.");
    if (!result?.session) throw new Error(result?.error || "Extension unavailable.");
    const status = await requestExtensionSession("bridge-status");
    if (epoch !== sessionEpoch.current) throw new Error("Account changed.");
    linkSession(result.session, status?.localWordCount || 0);
  }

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
      if (cached) {
        setPreferences({ ...DEFAULT_PREFERENCES, ...cached });
        if (cached.uiLanguage === "vi" || cached.uiLanguage === "en") applyUiLanguage(cached.uiLanguage);
      }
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
      if (settings.uiLanguage === "vi" || settings.uiLanguage === "en") applyUiLanguage(settings.uiLanguage);
      try { window.localStorage.setItem(key, JSON.stringify(settings)); } catch {}
    })().catch(() => {});
    return () => { active = false; };
  }, [applyUiLanguage, user?.id]);

  useEffect(() => {
    const owner = user?.id;
    if (!owner) return;
    const refreshLanguage = () => {
      const version = preferenceVersion.current;
      void (async () => {
        const token = await tokenRef.current();
        if (!token) return;
        const response = await fetch("/api/preferences", { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) return;
        const result = await response.json() as { settings?: unknown };
        const settings = sanitizePreferenceSettings(result.settings);
        if (ownerRef.current !== owner || version !== preferenceVersion.current || !settings) return;
        if (typeof settings.activeDeck === "string") setPreferences(previous => ({ ...previous, activeDeck: settings.activeDeck as string }));
        if (settings.uiLanguage === "en" || settings.uiLanguage === "vi") applyUiLanguage(settings.uiLanguage);
      })().catch(() => {});
    };
    window.addEventListener("focus", refreshLanguage);
    return () => window.removeEventListener("focus", refreshLanguage);
  }, [applyUiLanguage, user?.id]);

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
      if (linkedUser.current === owner) {
        void requestExtensionSession("bridge-sync-preferences", { userId: owner });
      }
    });
    preferenceWrites.current = operation;
    return operation;
  }, [user?.id]);

  const setUiLanguage = useCallback(async (language: UiLanguage) => {
    applyUiLanguage(language);
    if (user) await updatePreferences({ uiLanguage: language });
  }, [applyUiLanguage, updatePreferences, user]);

  function recoverWebSession(): void {
    const current = sessionRef.current;
    if (!current) return;
    sessionEpoch.current++;
    ownerRef.current = undefined;
    linkedUser.current = null;
    sessionRef.current = null;
    try {
      window.localStorage.setItem(WEB_RECOVERY_USER_KEY, current.userId);
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.localStorage.removeItem(LINKED_USER_KEY);
    } catch { /* Sign-in still works without persisted recovery. */ }
    setSession(null); setUser(null); setWebRecoveryAvailable(false); setBridgeError("");
    window.location.assign("/");
  }

  async function signOut(): Promise<void> {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    sessionEpoch.current++;
    const signOutEpoch = sessionEpoch.current;
    ownerRef.current = undefined;
    const previousSession = session;
    const wasLinked = linkedUser.current === previousSession?.userId;
    linkedUser.current = null;
    sessionRef.current = null;
    setSession(null);
    setWebRecoveryAvailable(false);
    try { window.localStorage.removeItem(SESSION_STORAGE_KEY); window.localStorage.removeItem(LINKED_USER_KEY); window.localStorage.removeItem(WEB_RECOVERY_USER_KEY); } catch {}
    try {
      if (wasLinked && previousSession) {
        let sessionId: string | null = null;
        try { sessionId = queueExtensionSignOut(window.localStorage, previousSession); } catch { /* Storage may be unavailable. */ }
        const result = await requestExtensionSession("bridge-sign-out", { userId: previousSession.userId, ...(sessionId ? { sessionId } : {}) });
        if (result && !result.error) {
          if (sessionId) try { clearExtensionSignOut(window.localStorage, previousSession.userId, sessionId); } catch {}
          setExtensionAccount(null); setLocalWordCount(0); return;
        }
        setBridgeError(sessionId ? "Extension sign-out will complete when it reconnects." : "Extension unavailable. Sign out from the extension when it is available.");
      }
      if (previousSession) {
        try {
          await fetch("/api/auth/session", {
            method: "POST", headers: { "content-type": "application/json" },
            signal: AbortSignal.timeout(6000),
            body: JSON.stringify({ action: "sign-out", accessToken: previousSession.accessToken,
              refreshToken: previousSession.refreshToken }),
          });
        } catch { /* Local sign-out is complete even if the remote session expired. */ }
      }
    } finally {
      if (sessionEpoch.current === signOutEpoch) setUser(null);
      signingOutRef.current = false;
      setSigningOut(false);
    }
  }

  const value = useMemo(
    () => ({
      user,
      ready,
      signIn,
      signUp,
      signOut,
      signingOut,
      getAccessToken,
      preferences,
      updatePreferences,
      extensionAccount,
      continueWithExtension,
      uiLanguage,
      setUiLanguage,
    }),
    [extensionAccount, getAccessToken, preferences, ready, session, setUiLanguage, signingOut, uiLanguage, updatePreferences, user],
  );

  return <LearningCenterContext.Provider value={value}>{children}
    {bridgeConflict && session && <div role="alert" className="lingora-session-notice">
      {t(uiLanguage, "extensionConflict", { email: bridgeConflict })} <button type="button" onClick={() => void adoptWebSession(session, true)}>{t(uiLanguage, "switchExtension", { email: user?.email || "" })}</button>
      <button type="button" onClick={() => setBridgeConflict(null)}>{t(uiLanguage, "keepSeparate")}</button>
    </div>}
    {localWordCount > 0 && user && linkedUser.current === user.id && <div role="status" className="lingora-session-notice">
      {t(uiLanguage, "localWordsPrompt", { count: localWordCount, email: user.email })}
      {([ ["import", "importing"], ["keep", "keepLocal"] ] as const).map(([choice, label]) => <button key={choice} type="button" onClick={() => {
        void requestExtensionSession("bridge-resolve-local-words", { userId: user.id, choice }).then(result => {
          if (result && !result.error) setLocalWordCount(0); else setBridgeError(result?.error || "Extension unavailable.");
        });
      }}>{t(uiLanguage, label)}</button>)}{bridgeError && !webRecoveryAvailable && <span>{translateFixedUi(bridgeError, uiLanguage)}</span>}
    </div>}
    {bridgeError && (!localWordCount || webRecoveryAvailable) && <div role="alert" className="lingora-session-notice">{translateFixedUi(bridgeError, uiLanguage)}{webRecoveryAvailable && <button type="button" onClick={recoverWebSession}>{t(uiLanguage, "signInAgainOnWeb")}</button>}<button type="button" onClick={() => setBridgeError("")}>{t(uiLanguage, "dismiss")}</button></div>}
  </LearningCenterContext.Provider>;
}

export function useLearningCenter(): LearningCenterContextValue {
  const context = useContext(LearningCenterContext);
  if (!context) {
    throw new Error("useLearningCenter must be used within LearningCenterProvider");
  }
  return context;
}
