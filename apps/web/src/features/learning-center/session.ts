import type { Session } from "@lingora/shared";

export function parseStoredSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const session = value as Record<string, unknown>;
    if (typeof session.accessToken !== "string" || !session.accessToken ||
        typeof session.refreshToken !== "string" || !session.refreshToken ||
        typeof session.userId !== "string" || !session.userId ||
        typeof session.email !== "string" || !session.email) return null;
    if (session.expiresAt !== undefined &&
        (typeof session.expiresAt !== "number" || !Number.isFinite(session.expiresAt))) return null;
    return session as unknown as Session;
  } catch {
    return null;
  }
}

export function sessionNeedsRefresh(session: Session, nowSeconds = Date.now() / 1000): boolean {
  return typeof session.expiresAt !== "number" || session.expiresAt <= nowSeconds + 60;
}

export function shouldClearStoredSession(status: number): boolean {
  return status === 400 || status === 401;
}
