import {
  isRecord,
  sessionNeedsRefresh,
  shouldClearStoredSession,
  type DataRecord,
  type Session,
} from '@vocamori/shared';
import { requestApiJson } from '../../platform/api';
import { STORAGE_KEYS, readLocal, removeLocal, withSessionMutation, writeLocal } from '../../platform/storage';

let refreshing: Promise<Session> | null = null;

/** Serialize refreshes in the background so callers cannot rotate the same token concurrently. */
export async function getCurrentSession(expectedUserId?: string): Promise<Session> {
  const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
  if (!session) throw new Error('Sign in required');
  if (expectedUserId && session.userId !== expectedUserId) throw new Error('Account changed');
  if (!sessionNeedsRefresh(session)) return session;
  if (!refreshing) {
    const previous = session;
    refreshing = (async () => {
      let refreshed: { session: Session };
      try {
        refreshed = await requestApiJson('/api/auth/session', {
          method: 'POST',
          body: JSON.stringify({ action: 'refresh', refreshToken: previous.refreshToken }),
        });
      } catch (error) {
        if (isRecord(error) && typeof error.status === 'number' && shouldClearStoredSession(error.status)) {
          await withSessionMutation(async () => {
            const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
            if (current?.userId === previous.userId && current.refreshToken === previous.refreshToken)
              await removeLocal(STORAGE_KEYS.session);
          });
        }
        throw error;
      }
      await withSessionMutation(async () => {
        const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
        if (
          current?.userId !== previous.userId ||
          current.refreshToken !== previous.refreshToken ||
          refreshed.session.userId !== previous.userId
        ) {
          throw new Error('Account changed');
        }
        await writeLocal({ [STORAGE_KEYS.session]: refreshed.session });
      });
      return refreshed.session;
    })().finally(() => {
      refreshing = null;
    });
  }
  const updated = await refreshing;
  if (expectedUserId && updated.userId !== expectedUserId) throw new Error('Account changed');
  return updated;
}

export async function apiRequest<T extends DataRecord = DataRecord>(
  path: string,
  options: RequestInit = {},
  authenticated = false,
  timeoutMs?: number,
  expectedUserId?: string,
): Promise<T> {
  const requestSession = authenticated ? await getCurrentSession(expectedUserId) : undefined;
  let result: T;
  try {
    result = await requestApiJson<T>(
      path,
      requestSession
        ? {
            ...options,
            headers: { Authorization: `Bearer ${requestSession.accessToken}` },
          }
        : options,
      timeoutMs,
    );
  } catch (error) {
    if (requestSession && isRecord(error) && error.status === 401) {
      await withSessionMutation(async () => {
        const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
        if (current?.userId === requestSession.userId && current.accessToken === requestSession.accessToken) {
          await removeLocal(STORAGE_KEYS.session);
        }
      });
    }
    throw error;
  }
  if (expectedUserId) {
    const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
    if (current?.userId !== expectedUserId) throw new Error('Account changed');
  }
  return result;
}
