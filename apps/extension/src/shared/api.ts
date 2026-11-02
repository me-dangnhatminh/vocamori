import { STORAGE_KEYS, readLocal, removeLocal, withSessionMutation, writeLocal } from "./storage";
import type { DataRecord, Session } from "@lingora/shared";

declare const __LINGORA_API_ORIGIN__: string;
export const API_BASE_URL = __LINGORA_API_ORIGIN__;
const REQUEST_TIMEOUT_MS = 8000;
let refreshing: Promise<Session> | null = null;

/** Serialize refreshes in the background so callers cannot rotate the same token concurrently. */
export async function getCurrentSession(expectedUserId?: string): Promise<Session> {
  const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
  if (!session) throw new Error("Sign in required");
  if (expectedUserId && session.userId !== expectedUserId) throw new Error("Account changed");
  if (session.expiresAt && session.expiresAt * 1000 >= Date.now() + 60000) return session;
  if (!refreshing) {
    const previous = session;
    refreshing = (async () => {
      let refreshed: { session: Session };
      try {
        refreshed = await apiRequest("/api/auth/session", {
          method: "POST", body: JSON.stringify({ action: "refresh", refreshToken: previous.refreshToken }),
        });
      } catch (error) {
        if (error instanceof Error && error.message === "Session expired") {
          await withSessionMutation(async () => {
            const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
            if (current?.userId === previous.userId && current.refreshToken === previous.refreshToken) await removeLocal(STORAGE_KEYS.session);
          });
        }
        throw error;
      }
      await withSessionMutation(async () => {
        const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
        if (current?.userId !== previous.userId || current.refreshToken !== previous.refreshToken || refreshed.session.userId !== previous.userId) {
          throw new Error("Account changed");
        }
        await writeLocal({ [STORAGE_KEYS.session]: refreshed.session });
      });
      return refreshed.session;
    })().finally(() => { refreshing = null; });
  }
  const updated = await refreshing;
  if (expectedUserId && updated.userId !== expectedUserId) throw new Error("Account changed");
  return updated;
}

export async function apiRequest<T extends DataRecord = DataRecord>(
  path: string,
  options: RequestInit = {},
  authenticated = false,
  timeoutMs = REQUEST_TIMEOUT_MS,
  expectedUserId?: string,
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let requestSession: Session | undefined;
  if (authenticated) {
    requestSession = await getCurrentSession(expectedUserId);
    headers.Authorization = `Bearer ${requestSession.accessToken}`;
  }

  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      ...(controller && !options.signal ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
  const result = await response.json().catch(() => ({})) as DataRecord;
  if (!response.ok) {
    if (authenticated && response.status === 401 && requestSession) {
      await withSessionMutation(async () => {
        const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
        if (current?.userId === requestSession.userId && current.accessToken === requestSession.accessToken) await removeLocal(STORAGE_KEYS.session);
      });
    }
    throw Object.assign(new Error(typeof result.error === "string" ? result.error : `Request failed (${response.status})`), { status: response.status });
  }
  if (expectedUserId) {
    const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
    if (current?.userId !== expectedUserId) throw new Error("Account changed");
  }
  return result as T;
}
