export type DataRecord = Record<string, unknown>;

export type TranslationEngine = "google" | "mymemory";

export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt?: number;
  email?: string;
  userId: string;
}

export interface SavedWord {
  id?: string;
  word: string;
  context: string;
  url: string;
  savedAt: number;
  book: string;
  ownerId?: string | null;
}

export interface WordCache {
  userId: string;
  words: SavedWord[];
  cachedAt: number;
}

export function isRecord(value: unknown): value is DataRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error || "Unknown error");
}
