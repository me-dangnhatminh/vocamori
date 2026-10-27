export type DataRecord = Record<string, unknown>;

import type { SavedWord, SavedSentence } from "@lingora/shared";
export type { SavedWord, SavedSentence, Session } from "@lingora/shared";

export interface PendingSentence extends Omit<SavedSentence, "id"> {
  clientMutationId: string;
  ownerId?: string | null;
}

export interface PendingDeletion {
  id?: string;
  word: string;
  ownerId: string | null;
  deletedAt: number;
}

export interface PendingReview {
  wordId: string;
  word: string;
  grade: "again" | "hard" | "good" | "easy";
  clientMutationId: string;
  reviewedAt: number;
  ownerId: string;
}

export interface WordCache {
  userId: string;
  words: SavedWord[];
  cachedAt: number;
  terms?: string[];
  termsCachedAt?: number;
}

export function isRecord(value: unknown): value is DataRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error || "Unknown error");
}
