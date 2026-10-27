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
/** Cursor preserves database timestamp precision, including fractional microseconds. */
export function formatPaginationCursor(savedAtIso: string, id: string): string {
  return `${savedAtIso}|${id}`;
}

export function parsePaginationCursor(raw: string): { savedAtIso: string; id: string } | null {
  const parts = raw.split("|");
  if (parts.length !== 2) return null;
  const [savedAtIso, id] = parts;
  if (!savedAtIso || !id || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(savedAtIso) ||
      !Number.isFinite(Date.parse(savedAtIso)) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return { savedAtIso, id };
}
