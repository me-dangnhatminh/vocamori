/**
 * @vocamori/shared/preferences — Highlight Styles, Site Rules & User Preferences Validation
 */

import {
  DEFAULT_DECK_NAME,
  DEFAULT_TRANSLATION_ENGINE,
  normalizeTranslationEngine,
  SUBTITLE_FONT_SIZES,
  SUBTITLE_LANGUAGE_MODES,
  SUBTITLE_SPEED_OPTIONS,
  SUPPORTED_LANGUAGES,
  SUPPORTED_LANGUAGE_CODES,
} from '../constants/index.ts';
import { deckOf, normalizeLegacyDeckSettings } from '../vocabulary/index.ts';
import { ALL_RECALL_MODES, type RecallSettings } from '../srs/index.ts';
import type { SubtitleFontSize, SubtitleLanguageMode, TranslationEngineId } from '../types/index.ts';
import type { UiLanguage } from '../i18n/index.ts';
import type { EnglishAccent } from '../linguistics/dictionary.ts';

export const DEFAULT_HIGHLIGHT_STYLE = 'text-color' as const;
export const DEFAULT_HIGHLIGHT_COLOR = '#e7853d';

export const HIGHLIGHT_STYLE_LABELS = {
  annotation: 'Marker',
  color: 'Color',
  opacity: 'Soft',
  underline: 'Underline',
  bold: 'Bold',
  'text-color': 'Text color',
} as const;

export type HighlightStyle = keyof typeof HIGHLIGHT_STYLE_LABELS;

export function normalizeHighlightStyle(value: unknown): HighlightStyle {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(HIGHLIGHT_STYLE_LABELS, value)
    ? (value as HighlightStyle)
    : DEFAULT_HIGHLIGHT_STYLE;
}

export function normalizeHighlightColor(value: unknown): string {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : DEFAULT_HIGHLIGHT_COLOR;
}

export type SiteMode = 'blacklist' | 'whitelist';
export type SiteRules = { blacklist?: string[]; whitelist?: string[] };

/** Extract and normalize an HTTP/HTTPS hostname without credentials. */
export function normalizeDomain(value: string): string {
  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.hostname.toLowerCase() : '';
  } catch {
    return '';
  }
}

/** Determine whether a hostname is allowed under the current blacklist/whitelist mode. */
export function siteAllowed(domain: string, siteMode: string, siteRules: SiteRules): boolean {
  if (!domain) return false;
  const mode: SiteMode = siteMode === 'whitelist' ? 'whitelist' : 'blacklist';
  const rules = Array.isArray(siteRules?.[mode]) ? siteRules[mode] || [] : [];
  const listed = rules.some((rule) => domain === rule || domain.endsWith(`.${rule}`));
  return mode === 'whitelist' ? listed : !listed;
}

export type RecallSettingsPatch = Record<string, RecallSettings | null>;

export const VOICE_ENGINES = ['auto', 'google', 'microsoft', 'system'] as const;
export type VoiceEngine = (typeof VOICE_ENGINES)[number];
export const SPEECH_RATES = [0.75, 1, 1.25] as const;

export interface UserPreferences {
  sourceLanguage: string;
  targetLanguage: string;
  uiLanguage?: UiLanguage;
  translationEngine: string;
  captionEngine: string;
  siliconflowModel: string;
  pronunciationAccent: EnglishAccent;
  voiceEngine: VoiceEngine;
  speechRate: number;
  subtitleMode: SubtitleLanguageMode;
  subtitleSpeed: number;
  subtitleSecondaryLanguage: string;
  subtitleFontSize: SubtitleFontSize;
  autoPauseSubtitle: boolean;
  activeDeck: string;
}

export const YOUTUBE_INKS = ['mint', 'sky', 'rose'] as const;
export const YOUTUBE_DISPLAY = ['karaoke', 'full', 'progressive', 'listen'] as const;
export const YOUTUBE_HOVER = ['off', 'saved', 'all'] as const;
export interface YoutubePreferences {
  youtubeInk: (typeof YOUTUBE_INKS)[number];
  youtubeDisplay: (typeof YOUTUBE_DISPLAY)[number];
  youtubeHover: (typeof YOUTUBE_HOVER)[number];
  youtubeDictationBoxes: boolean;
  youtubeDictationStrict: boolean;
  youtubeDictationSound: boolean;
  youtubeDictationTranslation: boolean;
  youtubeDictationVolume: number;
  youtubeGuide: 'progress' | 'word' | 'line' | 'off';
  youtubeSpeakingWait: number;
  youtubeAnchor: 'top' | 'second' | 'center';
  youtubeOverlay: boolean;
  youtubeTheme: 'auto' | 'dark' | 'light';
  youtubePause: boolean;
  youtubeBuffer: boolean;
  youtubeHighlights: boolean;
  youtubePhrases: boolean;
  youtubeForms: boolean;
}

export interface PreferenceSettings extends UserPreferences, YoutubePreferences {
  translationEngine: TranslationEngineId;
  captionEngine: TranslationEngineId;
  enabled: boolean;
  autoTranslateSelection: boolean;
  instantWordSelection: boolean;
  detectReadingSource: boolean;
  readingLevel: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  savedWordHoverTranslation: boolean;
  newWordsEnabled: boolean;
  siteMode: SiteMode;
  siteRules: Required<SiteRules>;
  highlightStyle: HighlightStyle;
  highlightColor: string;
  knownWords: string[];
  vocabularyDecks: string[];
  lookupCounts: Record<string, number>;
  bilingualParagraphMode: boolean;
  recallSettings?: RecallSettingsPatch;
}

export const DEFAULT_PREFERENCES: Readonly<PreferenceSettings> = {
  enabled: true,
  autoTranslateSelection: false,
  instantWordSelection: false,
  detectReadingSource: false,
  readingLevel: 'B1',
  savedWordHoverTranslation: true,
  sourceLanguage: 'en',
  targetLanguage: 'vi',
  translationEngine: DEFAULT_TRANSLATION_ENGINE,
  captionEngine: DEFAULT_TRANSLATION_ENGINE,
  siliconflowModel: '',
  pronunciationAccent: 'US',
  voiceEngine: 'auto',
  speechRate: 1,
  newWordsEnabled: false,
  siteMode: 'blacklist',
  siteRules: { blacklist: [], whitelist: [] },
  highlightStyle: DEFAULT_HIGHLIGHT_STYLE,
  highlightColor: DEFAULT_HIGHLIGHT_COLOR,
  knownWords: [],
  activeDeck: DEFAULT_DECK_NAME,
  vocabularyDecks: [DEFAULT_DECK_NAME],
  lookupCounts: {},
  subtitleMode: 'bilingual',
  subtitleSpeed: 1,
  subtitleSecondaryLanguage: 'ja',
  subtitleFontSize: 'md',
  autoPauseSubtitle: false,
  youtubeInk: 'mint',
  youtubeDisplay: 'karaoke',
  youtubeHover: 'saved',
  youtubeDictationBoxes: false,
  youtubeDictationStrict: false,
  youtubeDictationSound: false,
  youtubeDictationTranslation: false,
  youtubeDictationVolume: 25,
  youtubeGuide: 'progress',
  youtubeSpeakingWait: 0,
  youtubeAnchor: 'second',
  youtubeOverlay: false,
  youtubeTheme: 'auto',
  youtubePause: false,
  youtubeBuffer: true,
  youtubeHighlights: true,
  youtubePhrases: true,
  youtubeForms: true,
  bilingualParagraphMode: false,
};

export const ALLOWED_PREFERENCE_KEYS = new Set([...Object.keys(DEFAULT_PREFERENCES), 'uiLanguage', 'recallSettings']);

export function normalizeVoiceEngine(value: unknown): VoiceEngine {
  return VOICE_ENGINES.find((engine) => engine === value) ?? DEFAULT_PREFERENCES.voiceEngine;
}

export function normalizeSpeechRate(value: unknown): number {
  return SPEECH_RATES.find((rate) => rate === value) ?? DEFAULT_PREFERENCES.speechRate;
}

export function normalizePronunciationAccent(value: unknown): EnglishAccent {
  return value === 'UK' ? 'UK' : DEFAULT_PREFERENCES.pronunciationAccent;
}

/** An empty model preference delegates model selection to the provider. */
export function normalizeTranslationModel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const model = value.normalize('NFC').trim();
  return model && model.length <= 100 ? model : undefined;
}

export function translationModel(engine: string, model: unknown): { model?: string } {
  const normalized = engine === 'siliconflow' ? normalizeTranslationModel(model) : undefined;
  return normalized ? { model: normalized } : {};
}

function normalizeLearningLanguage(value: unknown, fallback: string): string {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return SUPPORTED_LANGUAGE_CODES.has(normalized) ? normalized : fallback;
}

/** Validate per-deck settings without silently replacing malformed input with defaults. */
export function sanitizeRecallSettings(value: unknown): RecallSettingsPatch | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > 500) return null;
  const result: RecallSettingsPatch = {};
  const seen = new Set<string>();
  for (const [rawName, raw] of entries) {
    const name = rawName.normalize('NFC').trim();
    if (!name || name.length > 60 || seen.has(name)) return null;
    seen.add(name);
    if (raw === null) {
      Object.defineProperty(result, name, { value: null, enumerable: true, writable: true, configurable: true });
      continue;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const entry = raw as Record<string, unknown>;
    if (
      Object.keys(entry).some((key) => !['order', 'scope', 'mode', 'modes', 'limit', 'direction'].includes(key)) ||
      !['priority', 'sequential', 'random'].includes(String(entry.order)) ||
      !['dueOnly', 'dueNew', 'all'].includes(String(entry.scope)) ||
      !ALL_RECALL_MODES.includes(entry.mode as RecallSettings['mode']) ||
      !(
        entry.limit === 'all' ||
        (typeof entry.limit === 'number' && Number.isInteger(entry.limit) && entry.limit >= 1 && entry.limit <= 500)
      ) ||
      !['envi', 'vien'].includes(String(entry.direction))
    )
      return null;
    if (
      entry.modes !== undefined &&
      (!Array.isArray(entry.modes) ||
        entry.modes.length < 1 ||
        entry.modes.length > 4 ||
        entry.modes.some((mode) => !ALL_RECALL_MODES.includes(mode)) ||
        new Set(entry.modes).size !== entry.modes.length ||
        entry.modes[0] !== entry.mode)
    )
      return null;
    const settings = {
      order: entry.order as RecallSettings['order'],
      scope: entry.scope as RecallSettings['scope'],
      mode: entry.mode as RecallSettings['mode'],
      ...(entry.modes ? { modes: entry.modes as RecallSettings['modes'] } : {}),
      limit: entry.limit as RecallSettings['limit'],
      direction: entry.direction as RecallSettings['direction'],
    };
    Object.defineProperty(result, name, { value: settings, enumerable: true, writable: true, configurable: true });
  }
  return result;
}

const BOOLEAN_PREFERENCE_KEYS = new Set([
  'enabled',
  'autoTranslateSelection',
  'instantWordSelection',
  'detectReadingSource',
  'savedWordHoverTranslation',
  'newWordsEnabled',
  'autoPauseSubtitle',
  'youtubeOverlay',
  'youtubeDictationBoxes',
  'youtubeDictationStrict',
  'youtubeDictationSound',
  'youtubeDictationTranslation',
  'youtubePause',
  'youtubeBuffer',
  'youtubeHighlights',
  'youtubePhrases',
  'youtubeForms',
  'bilingualParagraphMode',
]);

/**
 * Validate and sanitize a raw preferences payload across Web, Extension, and Backend API.
 * Returns `null` if any provided field violates schema constraints.
 */
export function sanitizePreferenceSettings(value: unknown): Record<string, unknown> | null {
  return parsePreferenceSettings(value, false);
}

/** Read persisted settings independently so an old or invalid field cannot hide valid fields. */
export function readPreferenceSettings(value: unknown): Partial<PreferenceSettings> {
  const stored = parsePreferenceSettings(value, true) ?? {};
  if ('sourceLanguage' in stored)
    stored.sourceLanguage = normalizeLearningLanguage(stored.sourceLanguage, DEFAULT_PREFERENCES.sourceLanguage);
  if ('targetLanguage' in stored)
    stored.targetLanguage = normalizeLearningLanguage(stored.targetLanguage, DEFAULT_PREFERENCES.targetLanguage);
  if ('translationEngine' in stored) stored.translationEngine = normalizeTranslationEngine(stored.translationEngine);
  if ('captionEngine' in stored) stored.captionEngine = normalizeTranslationEngine(stored.captionEngine);
  if ('pronunciationAccent' in stored)
    stored.pronunciationAccent = normalizePronunciationAccent(stored.pronunciationAccent);
  if ('activeDeck' in stored) stored.activeDeck = deckOf({ deck: stored.activeDeck as string });
  if ('siteMode' in stored)
    stored.siteMode = stored.siteMode === 'whitelist' ? 'whitelist' : DEFAULT_PREFERENCES.siteMode;
  if ('highlightStyle' in stored) stored.highlightStyle = normalizeHighlightStyle(stored.highlightStyle);
  if ('highlightColor' in stored) stored.highlightColor = normalizeHighlightColor(stored.highlightColor);
  return stored as Partial<PreferenceSettings>;
}

export function resolvePreferences(value: unknown): PreferenceSettings {
  return { ...DEFAULT_PREFERENCES, ...readPreferenceSettings(value) };
}

function parsePreferenceSettings(value: unknown, reading: boolean): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = normalizeLegacyDeckSettings(value as Record<string, unknown>);
  const output: Record<string, unknown> = {};
  for (const [key, setting] of Object.entries(input)) {
    if (!ALLOWED_PREFERENCE_KEYS.has(key)) continue;
    // Older Chrome installs stored only the list for the active site mode.
    const value =
      reading && key === 'siteRules' && setting && typeof setting === 'object' && !Array.isArray(setting)
        ? { ...DEFAULT_PREFERENCES.siteRules, ...setting }
        : setting;
    const result = parsePreferenceValue(key, value);
    if (result === null) {
      if (!reading) return null;
    } else {
      output[key] = result;
    }
  }
  return output;
}

function parsePreferenceValue(key: string, setting: unknown): unknown {
  if (key === 'voiceEngine') return normalizeVoiceEngine(setting) === setting ? setting : null;
  if (key === 'speechRate') return normalizeSpeechRate(setting) === setting ? setting : null;
  if (key === 'youtubeSpeakingWait')
    return typeof setting === 'number' && [0, 3, 5, 8, 10, 15].includes(setting) ? setting : null;
  if (key === 'youtubeAnchor')
    return setting === 'top' || setting === 'second' || setting === 'center' ? setting : null;
  if (key === 'youtubeTheme') return setting === 'auto' || setting === 'light' || setting === 'dark' ? setting : null;
  if (key === 'youtubeInk') return YOUTUBE_INKS.find((ink) => ink === setting) ?? null;
  if (key === 'youtubeGuide')
    return setting === 'progress' || setting === 'word' || setting === 'line' || setting === 'off' ? setting : null;
  if (key === 'youtubeDictationVolume')
    return typeof setting === 'number' && Number.isInteger(setting) && setting >= 0 && setting <= 100 ? setting : null;
  if (key === 'youtubeDisplay' || key === 'youtubeHover') {
    const values: readonly string[] = key === 'youtubeDisplay' ? YOUTUBE_DISPLAY : YOUTUBE_HOVER;
    return typeof setting === 'string' && values.includes(setting) ? setting : null;
  }
  if (key === 'readingLevel') return typeof setting === 'string' && /^[ABC][12]$/.test(setting) ? setting : null;
  if (key === 'recallSettings') {
    const settings = sanitizeRecallSettings(setting);
    if (!settings) return null;
    return settings;
  }
  if (BOOLEAN_PREFERENCE_KEYS.has(key)) {
    if (typeof setting !== 'boolean') return null;
    return setting;
  }
  if (key === 'knownWords' || key === 'vocabularyDecks') {
    if (
      !Array.isArray(setting) ||
      setting.length > 500 ||
      setting.some((item) => typeof item !== 'string' || item.length > 60)
    ) {
      return null;
    }
    return [...new Set(setting.map((item) => item.normalize('NFC').trim()).filter(Boolean))];
  }
  if (key === 'lookupCounts') {
    if (!setting || typeof setting !== 'object' || Array.isArray(setting)) return null;
    const entries = Object.entries(setting as Record<string, unknown>);
    if (
      entries.length > 500 ||
      entries.some(
        ([word, count]) =>
          !/^\p{L}[\p{L}\p{M}'’\-]*$/u.test(word) ||
          typeof count !== 'number' ||
          !Number.isInteger(count) ||
          count < 0 ||
          count > 1000000,
      )
    ) {
      return null;
    }
    return Object.fromEntries(entries);
  }
  if (key === 'siteRules') {
    if (!setting || typeof setting !== 'object' || Array.isArray(setting)) return null;
    const rules = setting as Record<string, unknown>;
    const normalized = { blacklist: rules.blacklist, whitelist: rules.whitelist };
    if (
      ![normalized.blacklist, normalized.whitelist].every(
        (items) =>
          Array.isArray(items) &&
          items.length <= 500 &&
          items.every((item) => typeof item === 'string' && item.length <= 253),
      )
    ) {
      return null;
    }
    return {
      blacklist: [
        ...new Set((normalized.blacklist as string[]).map((item) => item.toLowerCase().trim()).filter(Boolean)),
      ],
      whitelist: [
        ...new Set((normalized.whitelist as string[]).map((item) => item.toLowerCase().trim()).filter(Boolean)),
      ],
    };
  }
  if (key === 'subtitleSpeed') {
    if (typeof setting !== 'number' || !(SUBTITLE_SPEED_OPTIONS as readonly number[]).includes(setting)) {
      return null;
    }
    return setting;
  }
  if (key === 'uiLanguage') {
    if (setting !== 'vi' && setting !== 'en') return null;
    return setting;
  }
  if (key === 'subtitleMode') {
    if (typeof setting !== 'string' || !(SUBTITLE_LANGUAGE_MODES as readonly string[]).includes(setting)) {
      return null;
    }
    return setting;
  }
  if (key === 'subtitleSecondaryLanguage') {
    if (typeof setting !== 'string' || !SUPPORTED_LANGUAGES.some((language) => language.code === setting)) {
      return null;
    }
    return setting;
  }
  if (key === 'subtitleFontSize') {
    if (typeof setting !== 'string' || !(SUBTITLE_FONT_SIZES as readonly string[]).includes(setting)) {
      return null;
    }
    return setting;
  }
  if (typeof setting !== 'string' || setting.length > 100) return null;
  return setting.normalize('NFC').trim();
}
