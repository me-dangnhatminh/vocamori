import { apiRequest } from "../../shared/api";
import { STORAGE_KEYS, readLocal, removeLocal, writeLocal } from "../../shared/storage";
import type { DataRecord, Session } from "../../shared/types";

interface AuthDependencies {
  syncPending(): Promise<void>;
  fetchAllWordsFromApi(): Promise<unknown[]>;
  syncPendingSentences(): Promise<number>;
  syncPreferences(): Promise<unknown>;
  broadcastHighlights(): Promise<void>;
}

export function createAuthService(dependencies: AuthDependencies) {
  async function handle(message: DataRecord): Promise<DataRecord | null> {
    if (message.type === "auth-state") {
      const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
      return { email: session?.email || null };
    }
    if (message.type === "sign-in" || message.type === "sign-up") {
      const result = await apiRequest<DataRecord>("/api/auth/session", {
        method: "POST",
        body: JSON.stringify({
          action: message.type,
          email: message.email,
          password: message.password,
        }),
      });
      const session = result.session as Session | undefined;
      if (session) {
        await writeLocal({ [STORAGE_KEYS.session]: session });
        try {
          await Promise.all([dependencies.syncPending(), dependencies.syncPendingSentences()]);
          await dependencies.syncPreferences();
          const words = await dependencies.fetchAllWordsFromApi();
          await writeLocal({
            [STORAGE_KEYS.wordCache]: {
              userId: session.userId,
              words,
              cachedAt: Date.now(),
            },
          });
        } catch {
          // Retry when the shelf opens.
        }
        await dependencies.broadcastHighlights();
      }
      return {
        email: session?.email || null,
        confirmationRequired: result.confirmationRequired || false,
      };
    }
    if (message.type === "sign-out") {
      const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
      if (session) {
        try {
          await apiRequest("/api/auth/session", {
            method: "POST",
            body: JSON.stringify({
              action: "sign-out",
              accessToken: session.accessToken,
              refreshToken: session.refreshToken,
            }),
          });
        } catch {
          // Clear the local session even when offline.
        }
      }
      await removeLocal(STORAGE_KEYS.session);
      await removeLocal(STORAGE_KEYS.preferencesCache);
      await dependencies.broadcastHighlights();
      return { ok: true };
    }
    return null;
  }

  return { handle };
}
