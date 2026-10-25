"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@lingora/shared";
import { parseStoredSession, sessionNeedsRefresh } from "./session";

interface LearningCenterUser {
  id: string;
  email: string;
}

interface LearningCenterContextValue {
  user: LearningCenterUser | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}

const LearningCenterContext = createContext<LearningCenterContextValue | null>(null);
const SESSION_STORAGE_KEY = "lingora-session";

export function LearningCenterProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [user, setUser] = useState<LearningCenterUser | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      let restored: Session | null = null;
      try {
        restored = parseStoredSession(window.localStorage.getItem(SESSION_STORAGE_KEY));
        if (restored) {
          const response = await fetch("/api/auth/session", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "refresh", refreshToken: restored.refreshToken }),
          });
          const result = response.ok ? (await response.json()) as { session?: Session } : null;
          restored = result?.session ?? null;
        }
        if (active && restored) {
          setSession(restored);
          setUser({ id: restored.userId, email: restored.email || "" });
          window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(restored));
        } else if (active) {
          window.localStorage.removeItem(SESSION_STORAGE_KEY);
        }
      } catch {
        if (active) {
          try { window.localStorage.removeItem(SESSION_STORAGE_KEY); } catch {}
        }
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
    const response = await fetch("/api/auth/session", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "refresh", refreshToken: session.refreshToken }),
    });
    if (!response.ok) {
      setSession(null);
      setUser(null);
      try { window.localStorage.removeItem(SESSION_STORAGE_KEY); } catch {}
      return null;
    }
    const result = (await response.json()) as { session?: Session };
    if (!result.session) return null;
    setSession(result.session);
    setUser({ id: result.session.userId, email: result.session.email || "" });
    try { window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(result.session)); } catch {}
    return result.session.accessToken;
  }, [session]);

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
    }),
    [getAccessToken, ready, session, user],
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
