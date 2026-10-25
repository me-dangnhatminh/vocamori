export type DataRecord = Record<string, unknown>;

export type TranslationEngine = "google" | "mymemory";

import type { SavedWord } from "@lingora/shared";
export type { SavedWord, Session } from "@lingora/shared";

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
