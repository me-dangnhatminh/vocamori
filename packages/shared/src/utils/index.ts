/**
 * @vocamori/shared/utils — Pure Type Guards, Error Formatting & String Utilities
 */

import type { DataRecord } from '../types/index.ts';

/** Check if an unknown value is a non-null, non-array plain object record. */
export function isRecord(value: unknown): value is DataRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Extract a human-readable message from an unknown thrown value. */
export function errorMessage(error: unknown, fallback = 'Unknown error'): string {
  if (error instanceof Error && error.message) return error.message;
  if (isRecord(error) && typeof error.message === 'string' && error.message) {
    return error.message;
  }
  const text = String(error ?? '').trim();
  return text || fallback;
}

/** Escape special regular expression characters in a literal string. */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Normalize a string to Unicode NFC and trim surrounding whitespace. */
export function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.normalize('NFC').trim() : '';
}
/** Cursor preserves database timestamp precision, including fractional microseconds. */
export function formatPaginationCursor(savedAtIso: string, id: string): string {
  return `${savedAtIso}|${id}`;
}

export function parsePaginationCursor(raw: string): { savedAtIso: string; id: string } | null {
  const parts = raw.split('|');
  if (parts.length !== 2) return null;
  const [savedAtIso = '', id = ''] = parts;
  const timestamp = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-](\d{2}):\d{2})$/.exec(savedAtIso);
  if (
    !timestamp ||
    !Number.isFinite(Date.parse(savedAtIso)) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    return null;

  const [, calendarDate = '', offsetHours = '00'] = timestamp;
  // Date.parse can normalize impossible dates and accept offsets PostgreSQL rejects.
  if (
    calendarDate.startsWith('0000-') ||
    new Date(`${calendarDate}T00:00:00Z`).getUTCDate() !== Number(calendarDate.slice(-2)) ||
    Number(offsetHours) > 15
  )
    return null;
  return { savedAtIso, id };
}

/** Read the non-secret Supabase session ID from an access-token payload for local session matching.
 * This does not verify the JWT and must never be used to authorize a request. */
export function sessionIdFromAccessToken(token: unknown): string | null {
  if (typeof token !== 'string' || token.length > 8192) return null;
  const encoded = token.split('.')[1];
  if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let bits = 0,
    buffer = 0,
    decoded = '';
  for (const char of encoded) {
    buffer = (buffer << 6) | alphabet.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      decoded += String.fromCharCode((buffer >> bits) & 255);
    }
  }
  try {
    const payload: unknown = JSON.parse(decoded);
    const id = isRecord(payload) ? payload.session_id : null;
    return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      ? id
      : null;
  } catch {
    return null;
  }
}

/** Create a v4 identifier even when randomUUID is unavailable in an insecure context. */
export function createUuidV4(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
