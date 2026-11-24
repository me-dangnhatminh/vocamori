/**
 * @lingora/shared/preferences — Highlight Styles, Site Rules & User Preferences Validation
 */

import {
  SUBTITLE_FONT_SIZES,
  SUBTITLE_LANGUAGE_MODES,
  SUBTITLE_SPEED_OPTIONS,
  SUPPORTED_LANGUAGES,
} from "../constants/index.ts";
import { normalizeLegacyDeckSettings } from "../vocabulary/index.ts";
import { ALL_RECALL_MODES, type RecallSettings } from "../srs/index.ts";

export const DEFAULT_HIGHLIGHT_STYLE = "text-color" as const;
export const DEFAULT_AUTO_TRANSLATE_SELECTION = false;
export const DEFAULT_HIGHLIGHT_COLOR = "#e7853d";

export const HIGHLIGHT_STYLE_LABELS = {
  annotation: "Marker",
  color: "Color",
  opacity: "Soft",
  underline: "Underline",
  bold: "Bold",
  "text-color": "Text color",
} as const;

export type HighlightStyle = keyof typeof HIGHLIGHT_STYLE_LABELS;

export function normalizeHighlightStyle(value: unknown): HighlightStyle {
  return typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(HIGHLIGHT_STYLE_LABELS, value)
    ? (value as HighlightStyle)
    : DEFAULT_HIGHLIGHT_STYLE;
}

export function normalizeHighlightColor(value: unknown): string {
  return typeof value === "string" && /^#[\da-f]{6}$/i.test(value)
    ? value
    : DEFAULT_HIGHLIGHT_COLOR;
}

export type SiteMode = "blacklist" | "whitelist";
export type SiteRules = { blacklist?: string[]; whitelist?: string[] };

/** Extract and normalize an HTTP/HTTPS hostname without credentials. */
export function normalizeDomain(value: string): string {
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password
      ? url.hostname.toLowerCase()
      : "";
  } catch {
    return "";
  }
}

/** Determine whether a hostname is allowed under the current blacklist/whitelist mode. */
export function siteAllowed(domain: string, siteMode: string, siteRules: SiteRules): boolean {
  if (!domain) return false;
  const mode: SiteMode = siteMode === "whitelist" ? "whitelist" : "blacklist";
  const rules = Array.isArray(siteRules?.[mode]) ? siteRules[mode] || [] : [];
  const listed = rules.some(rule => domain === rule || domain.endsWith(`.${rule}`));
  return mode === "whitelist" ? listed : !listed;
}

export const ALLOWED_PREFERENCE_KEYS = new Set([
  "enabled",
  "autoTranslateSelection",
  "savedWordHoverTranslation",
  "sourceLanguage",
  "targetLanguage",
  "uiLanguage",
  "translationEngine",
  "captionEngine",
  "siliconflowModel",
  "pronunciationAccent",
  "newWordsEnabled",
  "siteMode",
  "siteRules",
  "highlightStyle",
  "highlightColor",
  "knownWords",
  "activeDeck",
  "vocabularyDecks",
  "lookupCounts",
  "subtitleMode",
  "subtitleSpeed",
  "subtitleSecondaryLanguage",
  "subtitleFontSize",
  "autoPauseSubtitle",
  "bilingualParagraphMode",
  "recallSettings",
]);

export type RecallSettingsPatch = Record<string, RecallSettings | null>;

/** Validate per-deck settings without silently replacing malformed input with defaults. */
export function sanitizeRecallSettings(value: unknown): RecallSettingsPatch | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > 500) return null;
  const result: RecallSettingsPatch = {};
  const seen = new Set<string>();
  for (const [rawName, raw] of entries) {
    const name = rawName.normalize("NFC").trim();
    if (!name || name.length > 60 || seen.has(name)) return null;
    seen.add(name);
    if (raw === null) { Object.defineProperty(result, name, { value: null, enumerable: true, writable: true, configurable: true }); continue; }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const entry = raw as Record<string, unknown>;
    if (Object.keys(entry).some(key => !["order", "scope", "mode", "modes", "limit", "direction"].includes(key)) ||
        !["priority", "sequential", "random"].includes(String(entry.order)) ||
        !["dueOnly", "dueNew", "all"].includes(String(entry.scope)) ||
        !ALL_RECALL_MODES.includes(entry.mode as RecallSettings["mode"]) ||
        !(entry.limit === "all" || typeof entry.limit === "number" && Number.isInteger(entry.limit) && entry.limit >= 1 && entry.limit <= 500) ||
        !["envi", "vien"].includes(String(entry.direction))) return null;
    if (entry.modes !== undefined && (!Array.isArray(entry.modes) || entry.modes.length < 1 || entry.modes.length > 4 ||
      entry.modes.some(mode => !ALL_RECALL_MODES.includes(mode)) || new Set(entry.modes).size !== entry.modes.length || entry.modes[0] !== entry.mode)) return null;
    const settings = { order: entry.order as RecallSettings["order"], scope: entry.scope as RecallSettings["scope"],
      mode: entry.mode as RecallSettings["mode"], ...(entry.modes ? { modes: entry.modes as RecallSettings["modes"] } : {}),
      limit: entry.limit as RecallSettings["limit"], direction: entry.direction as RecallSettings["direction"] };
    Object.defineProperty(result, name, { value: settings, enumerable: true, writable: true, configurable: true });
  }
  return result;
}

const BOOLEAN_PREFERENCE_KEYS = new Set([
  "enabled", "autoTranslateSelection", "savedWordHoverTranslation", "newWordsEnabled",
  "autoPauseSubtitle", "bilingualParagraphMode",
]);

/**
 * Validate and sanitize a raw preferences payload across Web, Extension, and Backend API.
 * Returns `null` if any provided field violates schema constraints.
 */
export function sanitizePreferenceSettings(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = normalizeLegacyDeckSettings(value as Record<string, unknown>);
  const output: Record<string, unknown> = {};
  for (const [key, setting] of Object.entries(input)) {
    if (!ALLOWED_PREFERENCE_KEYS.has(key)) continue;
    if (key === "recallSettings") {
      const settings = sanitizeRecallSettings(setting);
      if (!settings) return null;
      output[key] = settings;
      continue;
    }
    if (BOOLEAN_PREFERENCE_KEYS.has(key)) {
      if (typeof setting !== "boolean") return null;
      output[key] = setting;
      continue;
    }
    if (key === "knownWords" || key === "vocabularyDecks") {
      if (
        !Array.isArray(setting) ||
        setting.length > 500 ||
        setting.some(item => typeof item !== "string" || item.length > 60)
      ) {
        return null;
      }
      output[key] = [
        ...new Set(setting.map(item => item.normalize("NFC").trim()).filter(Boolean)),
      ];
      continue;
    }
    if (key === "lookupCounts") {
      if (!setting || typeof setting !== "object" || Array.isArray(setting)) return null;
      const entries = Object.entries(setting as Record<string, unknown>);
      if (
        entries.length > 500 ||
        entries.some(
          ([word, count]) =>
            !/^\p{L}[\p{L}\p{M}'’\-]*$/u.test(word) ||
            typeof count !== "number" ||
            !Number.isInteger(count) ||
            count < 0 ||
            count > 1000000,
        )
      ) {
        return null;
      }
      output[key] = Object.fromEntries(entries);
      continue;
    }
    if (key === "siteRules") {
      if (!setting || typeof setting !== "object" || Array.isArray(setting)) return null;
      const rules = setting as Record<string, unknown>;
      const normalized = { blacklist: rules.blacklist, whitelist: rules.whitelist };
      if (
        ![normalized.blacklist, normalized.whitelist].every(
          items =>
            Array.isArray(items) &&
            items.length <= 500 &&
            items.every(item => typeof item === "string" && item.length <= 253),
        )
      ) {
        return null;
      }
      output[key] = {
        blacklist: [
          ...new Set(
            (normalized.blacklist as string[]).map(item => item.toLowerCase().trim()).filter(Boolean),
          ),
        ],
        whitelist: [
          ...new Set(
            (normalized.whitelist as string[]).map(item => item.toLowerCase().trim()).filter(Boolean),
          ),
        ],
      };
      continue;
    }
    if (key === "subtitleSpeed") {
      if (
        typeof setting !== "number" ||
        !(SUBTITLE_SPEED_OPTIONS as readonly number[]).includes(setting)
      ) {
        return null;
      }
      output[key] = setting;
      continue;
    }
    if (key === "uiLanguage") {
      if (setting !== "vi" && setting !== "en") return null;
      output[key] = setting;
      continue;
    }
    if (key === "subtitleMode") {
      if (
        typeof setting !== "string" ||
        !(SUBTITLE_LANGUAGE_MODES as readonly string[]).includes(setting)
      ) {
        return null;
      }
      output[key] = setting;
      continue;
    }
    if (key === "subtitleSecondaryLanguage") {
      if (
        typeof setting !== "string" ||
        !SUPPORTED_LANGUAGES.some(language => language.code === setting)
      ) {
        return null;
      }
      output[key] = setting;
      continue;
    }
    if (key === "subtitleFontSize") {
      if (
        typeof setting !== "string" ||
        !(SUBTITLE_FONT_SIZES as readonly string[]).includes(setting)
      ) {
        return null;
      }
      output[key] = setting;
      continue;
    }
    if (typeof setting !== "string" || setting.length > 100) return null;
    output[key] = setting.normalize("NFC").trim();
  }
  return output;
}

