import {
  sessionIdFromAccessToken,
  sessionNeedsRefresh,
  shouldClearStoredSession,
  type Session,
} from '@vocamori/shared';
import { parseStoredSession } from './session';

const SESSION_KEY = 'lingora-session';
type WebLocks = { request<T>(name: string, callback: () => Promise<T>): Promise<T> };

/** Rotate a standalone Web session once across tabs; never restore a session removed during refresh. */
export async function refreshStandaloneSession(
  storage: Storage,
  expected: Session,
  request: typeof fetch,
  locks?: WebLocks,
): Promise<Session | null> {
  const run = async () => {
    const current = parseStoredSession(storage.getItem(SESSION_KEY));
    if (!current || current.userId !== expected.userId) throw new Error('Account changed.');
    const expectedId = sessionIdFromAccessToken(expected.accessToken);
    const currentId = sessionIdFromAccessToken(current.accessToken);
    if (expectedId ? currentId !== expectedId : current.refreshToken !== expected.refreshToken)
      throw new Error('Account changed.');
    if (!sessionNeedsRefresh(current)) return current;
    let response: Response;
    try {
      response = await request('/api/auth/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'refresh', refreshToken: current.refreshToken }),
      });
    } catch {
      throw new Error('Connection unavailable. Please try again.');
    }
    const latest = parseStoredSession(storage.getItem(SESSION_KEY));
    if (!latest || latest.userId !== current.userId || latest.refreshToken !== current.refreshToken)
      throw new Error('Account changed.');
    if (!response.ok) {
      if (shouldClearStoredSession(response.status)) {
        storage.removeItem(SESSION_KEY);
        return null;
      }
      throw new Error('Connection unavailable. Please try again.');
    }
    const data = (await response.json()) as { session?: Session };
    const updated = data.session;
    if (
      !updated ||
      updated.userId !== current.userId ||
      (currentId && sessionIdFromAccessToken(updated.accessToken) !== currentId)
    ) {
      throw new Error('Account changed.');
    }
    // Recheck after parsing the response: another tab may have signed out in the meantime.
    const afterParse = parseStoredSession(storage.getItem(SESSION_KEY));
    if (!afterParse || afterParse.userId !== current.userId || afterParse.refreshToken !== current.refreshToken)
      throw new Error('Account changed.');
    storage.setItem(SESSION_KEY, JSON.stringify(updated));
    return updated;
  };
  return locks ? locks.request('lingora-web-session-refresh', run) : run();
}
