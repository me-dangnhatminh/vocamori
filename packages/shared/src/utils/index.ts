/**
 * @lingora/shared/utils — Pure Type Guards, Error Formatting & String Utilities
 */

import type { DataRecord } from "../types/index.ts";

/** Check if an unknown value is a non-null, non-array plain object record. */
export function isRecord(value: unknown): value is DataRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Extract a human-readable message from an unknown thrown value. */
export function errorMessage(error: unknown, fallback = "Unknown error"): string {
  if (error instanceof Error && error.message) return error.message;
  if (isRecord(error) && typeof error.message === "string" && error.message) {
    return error.message;
  }
  const text = String(error ?? "").trim();
  return text || fallback;
}

/** Escape special regular expression characters in a literal string. */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Normalize a string to Unicode NFC and trim surrounding whitespace. */
export function normalizeText(value: unknown): string {
  return typeof value === "string" ? value.normalize("NFC").trim() : "";
}
