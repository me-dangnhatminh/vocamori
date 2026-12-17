import { sessionIdFromAccessToken, type Session } from '@vocamori/shared';
import type { ExtensionBridgeResult } from './extension-session';

const PREFIX = 'lingora-extension-signout:';
type Request = (type: string, payload?: Record<string, unknown>) => Promise<ExtensionBridgeResult | null>;

/** Persist only a session identifier, never an access or refresh token. */
export function queueExtensionSignOut(storage: Storage, session: Session): string | null {
  const sessionId = sessionIdFromAccessToken(session.accessToken);
  if (!sessionId) return null;
  storage.setItem(PREFIX + session.userId, sessionId);
  return sessionId;
}

export function clearExtensionSignOut(storage: Storage, userId: string, sessionId: string): void {
  if (storage.getItem(PREFIX + userId) === sessionId) storage.removeItem(PREFIX + userId);
}

/** Retry a sign-out only against the same account and exact login session. */
export async function flushExtensionSignOuts(
  storage: Storage,
  status: ExtensionBridgeResult,
  request: Request,
): Promise<ExtensionBridgeResult | null> {
  const entries: Array<[string, string]> = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key?.startsWith(PREFIX)) {
      const id = storage.getItem(key);
      if (id) entries.push([key.slice(PREFIX.length), id]);
    }
  }
  let changed = false;
  for (const [userId, sessionId] of entries) {
    if (status.userId !== userId) {
      clearExtensionSignOut(storage, userId, sessionId);
      continue;
    }
    const result = await request('bridge-sign-out', { userId, sessionId });
    if (!result || result.error) return null;
    clearExtensionSignOut(storage, userId, sessionId);
    changed = true;
  }
  if (!changed) return status;
  const refreshed = await request('bridge-status');
  return refreshed && !refreshed.error ? refreshed : null;
}
