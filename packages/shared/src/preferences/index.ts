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
    if (typeof setting !== "string" && typeof setting !== "boolean") return null;
    if (typeof setting === "string" && setting.length > 100) return null;
    output[key] = typeof setting === "string" ? setting.normalize("NFC").trim() : setting;
  }
  return output;
}

