import { API_BASE_URL, requestApiJson } from '../../platform/api';
import { broadcastTabMessage } from '../../platform/messaging';
import { getCurrentSession } from './session';
import {
  STORAGE_KEYS,
  readLocal,
  removeLocal,
  withSavedWordsMutation,
  withSessionMutation,
  writeLocal,
} from '../../platform/storage';
import { sessionIdFromAccessToken, type DataRecord, type SavedWord, type Session } from '@vocamori/shared';

function ownerlessSignature(words: SavedWord[]): string {
  return JSON.stringify(
    words
      .filter((word) => !word.ownerId)
      .map((word) => [word.word, word.savedAt, word.sourceLanguage, word.targetLanguage])
      .sort(),
  );
}

interface AuthDependencies {
  syncPending(): Promise<void>;
  fetchAllWordsFromApi(expectedOwner: string): Promise<unknown[]>;
  syncPendingSentences(): Promise<number>;
  syncPreferences(expectedOwner: string): Promise<unknown>;
  broadcastHighlights(): Promise<void>;
}

export function createAuthService(dependencies: AuthDependencies) {
  async function setSignedOutMarker(userId: string, signedOut: boolean) {
    const stored = await readLocal<{ bridgeSignedOutUsers?: Record<string, boolean> }>({
      [STORAGE_KEYS.bridgeSignedOutUsers]: {},
    });
    const markers = { ...(stored.bridgeSignedOutUsers || {}) };
    if (signedOut) markers[userId] = true;
    else delete markers[userId];
    await writeLocal({ [STORAGE_KEYS.bridgeSignedOutUsers]: markers });
  }

  function broadcastSignOut(userId: string, sessionId: string | null) {
    broadcastTabMessage(
      { url: [`${API_BASE_URL}/*`] },
      {
        type: 'bridge-auth-changed',
        action: 'signed-out',
        userId,
        ...(sessionId ? { sessionId } : {}),
      },
    );
  }

  async function syncAfterSignIn(session: Session) {
    try {
      const replay = await Promise.allSettled([dependencies.syncPending(), dependencies.syncPendingSentences()]);
      await dependencies.syncPreferences(session.userId);
      if (replay.every((result) => result.status === 'fulfilled')) {
        const words = await dependencies.fetchAllWordsFromApi(session.userId);
        const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
        if (current?.userId === session.userId)
          await writeLocal({ [STORAGE_KEYS.wordCache]: { userId: session.userId, words, cachedAt: Date.now() } });
      }
    } catch {
      /* Retry when the shelf opens. */
    }
    await dependencies.broadcastHighlights();
  }

  async function localWordCount(session?: Session): Promise<number> {
    if (!session) return 0;
    const { savedWords = [], ownerlessWordDecisions = {} } = await readLocal<{
      savedWords?: SavedWord[];
      ownerlessWordDecisions?: Record<string, string>;
    }>({ [STORAGE_KEYS.savedWords]: [], [STORAGE_KEYS.ownerlessWordDecisions]: {} });
    return ownerlessWordDecisions[session.userId] === ownerlessSignature(savedWords)
      ? 0
      : savedWords.filter((word) => !word.ownerId).length;
  }

  async function handle(message: DataRecord): Promise<DataRecord | null> {
    if (message.type === 'auth-state') {
      const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
      return { email: session?.email || null, localWordCount: await localWordCount(session) };
    }
    if (message.type === 'resolve-local-words') {
      await withSavedWordsMutation(async () => {
        const {
          session,
          savedWords = [],
          ownerlessWordDecisions = {},
          pendingUndoDeletions = [],
        } = await readLocal<{
          session?: Session;
          savedWords?: SavedWord[];
          ownerlessWordDecisions?: Record<string, string>;
          pendingUndoDeletions?: Array<{ ownerId?: string | null }>;
        }>([
          STORAGE_KEYS.session,
          STORAGE_KEYS.savedWords,
          STORAGE_KEYS.ownerlessWordDecisions,
          STORAGE_KEYS.pendingUndoDeletions,
        ]);
        if (!session || (message.choice !== 'import' && message.choice !== 'keep'))
          throw new Error('Invalid local word choice');
        if (message.choice === 'import' && pendingUndoDeletions.some((item) => !item.ownerId))
          throw new Error('Finish pending deletion before importing local words.');
        if (message.choice === 'import') {
          await writeLocal({
            [STORAGE_KEYS.savedWords]: savedWords.map((word) =>
              word.ownerId ? word : { ...word, ownerId: session.userId },
            ),
          });
        } else {
          await writeLocal({
            [STORAGE_KEYS.ownerlessWordDecisions]: {
              ...ownerlessWordDecisions,
              [session.userId]: ownerlessSignature(savedWords),
            },
          });
        }
      });
      if (message.choice === 'import') {
        try {
          await dependencies.syncPending();
        } catch {
          /* The owned queue remains for retry. */
        }
      }
      await dependencies.broadcastHighlights();
      return { ok: true, localWordCount: 0 };
    }
    if (message.type === 'sign-in' || message.type === 'sign-up') {
      const result = await requestApiJson<DataRecord>('/api/auth/session', {
        method: 'POST',
        body: JSON.stringify({
          action: message.type,
          email: message.email,
          password: message.password,
        }),
      });
      const session = result.session as Session | undefined;
      if (session) {
        await withSessionMutation(() => writeLocal({ [STORAGE_KEYS.session]: session }));
        await setSignedOutMarker(session.userId, false);
        await syncAfterSignIn(session);
      }
      return {
        email: session?.email || null,
        localWordCount: await localWordCount(session),
        confirmationRequired: result.confirmationRequired || false,
      };
    }
    if (message.type === 'sign-out') {
      const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
      if (
        typeof message.sessionId === 'string' &&
        sessionIdFromAccessToken(session?.accessToken) !== message.sessionId
      ) {
        return { ok: true, stale: true };
      }
      if (
        typeof message.expectedRefreshToken === 'string' &&
        typeof message.sessionId !== 'string' &&
        session?.refreshToken !== message.expectedRefreshToken
      ) {
        return { ok: true, stale: true };
      }
      if (session) {
        try {
          await requestApiJson('/api/auth/session', {
            method: 'POST',
            body: JSON.stringify({
              action: 'sign-out',
              accessToken: session.accessToken,
              refreshToken: session.refreshToken,
            }),
          });
        } catch {
          // Clear the local session even when offline.
        }
      }
      await withSessionMutation(async () => {
        const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
        const previousSessionId = sessionIdFromAccessToken(session?.accessToken);
        const currentSessionId = sessionIdFromAccessToken(current?.accessToken);
        if (
          current?.userId !== session?.userId ||
          (previousSessionId ? previousSessionId !== currentSessionId : current?.refreshToken !== session?.refreshToken)
        )
          throw new Error('Account changed');
        await removeLocal([STORAGE_KEYS.session, STORAGE_KEYS.preferencesCache]);
      });
      if (session) {
        await setSignedOutMarker(session.userId, true);
        broadcastSignOut(session.userId, sessionIdFromAccessToken(session.accessToken));
      }
      await dependencies.broadcastHighlights();
      return { ok: true };
    }
    return null;
  }

  async function handleBridge(message: DataRecord): Promise<DataRecord> {
    const { session, bridgeSignedOutUsers = {} } = await readLocal<{
      session?: Session;
      bridgeSignedOutUsers?: Record<string, boolean>;
    }>([STORAGE_KEYS.session, STORAGE_KEYS.bridgeSignedOutUsers]);
    if (message.type === 'bridge-status')
      return {
        userId: session?.userId || null,
        email: session?.email || null,
        signedOutUserIds: Object.keys(bridgeSignedOutUsers).filter((userId) => bridgeSignedOutUsers[userId]),
        localWordCount: await localWordCount(session),
      };
    if (message.type === 'bridge-get-session') {
      if (!session || message.userId !== session.userId) throw new Error('Account changed');
      return { session: await getCurrentSession(session.userId) };
    }
    if (message.type === 'bridge-adopt-session') {
      const incoming = message.session as Session | undefined;
      if (
        !incoming ||
        typeof incoming.userId !== 'string' ||
        !incoming.userId ||
        typeof incoming.accessToken !== 'string' ||
        !incoming.accessToken ||
        incoming.accessToken.length > 4096 ||
        typeof incoming.refreshToken !== 'string' ||
        !incoming.refreshToken ||
        incoming.refreshToken.length > 4096
      )
        throw new Error('Invalid session');
      if (session && session.userId !== incoming.userId && message.replace !== true)
        return { conflict: true, email: session.email || null };
      if (session && session.userId === incoming.userId) {
        const existingId = sessionIdFromAccessToken(session.accessToken);
        const incomingId = sessionIdFromAccessToken(incoming.accessToken);
        // A user who reauthenticated on Web can explicitly replace an older session
        // of the same account; otherwise the background remains the refresh owner.
        if (message.replace !== true || !existingId || !incomingId || existingId === incomingId) {
          return { session: await getCurrentSession(session.userId), localWordCount: await localWordCount(session) };
        }
      }
      const refreshed = await requestApiJson<{ session: Session }>('/api/auth/session', {
        method: 'POST',
        body: JSON.stringify({ action: 'refresh', refreshToken: incoming.refreshToken }),
      });
      if (!refreshed.session || refreshed.session.userId !== incoming.userId) throw new Error('Invalid session');
      const current = (await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session;
      if (current?.userId !== session?.userId || current?.refreshToken !== session?.refreshToken)
        throw new Error('Account changed');
      if (session) {
        const previousId = sessionIdFromAccessToken(session.accessToken);
        const signedOut = await handle({
          type: 'sign-out',
          expectedRefreshToken: session.refreshToken,
          ...(previousId ? { sessionId: previousId } : {}),
        });
        if (signedOut?.stale) throw new Error('Account changed');
      }
      await withSessionMutation(async () => {
        if ((await readLocal<{ session?: Session }>(STORAGE_KEYS.session)).session) throw new Error('Account changed');
        await writeLocal({ [STORAGE_KEYS.session]: refreshed.session });
      });
      await setSignedOutMarker(refreshed.session.userId, false);
      void syncAfterSignIn(refreshed.session).catch(() => {});
      return {
        session: await getCurrentSession(refreshed.session.userId),
        localWordCount: await localWordCount(refreshed.session),
      };
    }
    if (message.type === 'bridge-sign-out') {
      if (!session || message.userId !== session.userId) throw new Error('Account changed');
      if (message.sessionId !== undefined) {
        if (
          typeof message.sessionId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(message.sessionId)
        )
          throw new Error('Invalid session ID');
        if (sessionIdFromAccessToken(session.accessToken) !== message.sessionId) return { ok: true, stale: true };
      }
      return (await handle({ type: 'sign-out', sessionId: message.sessionId })) || { ok: true };
    }
    if (message.type === 'bridge-resolve-local-words') {
      if (!session || message.userId !== session.userId) throw new Error('Account changed');
      return (await handle({ type: 'resolve-local-words', choice: message.choice })) || { ok: true };
    }
    if (message.type === 'bridge-sync-preferences') {
      if (!session || message.userId !== session.userId) throw new Error('Account changed');
      await dependencies.syncPreferences(session.userId);
      return { ok: true };
    }
    throw new Error('Invalid bridge request');
  }

  return { handle, handleBridge };
}
