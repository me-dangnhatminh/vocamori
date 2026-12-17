/**
 * @vocamori/shared/constants — Shared Catalogs, Languages, Speech Locales & Subtitle Constants
 */

import type {
  SubtitleFontSize,
  SubtitleLanguageMode,
  TranslationEngineId,
  TranslationEngineMeta,
} from '../types/index.ts';

/** Canonical default vocabulary deck name across Web, Extension, and Database. */
export const DEFAULT_DECK_NAME = 'My words' as const;
export const DEFAULT_TRANSLATION_ENGINE = 'google' as const;

/** Maximum length of a normalized web selection sent for translation. */
export const MAX_SELECTION_TRANSLATION_CHARS = 2000;

export const TRANSLATION_ENGINE_CATALOG: readonly TranslationEngineMeta[] = [
  {
    id: 'google',
    name: 'Google Translate',
    shortName: 'Google',
    badge: 'Free',
    description: 'Fast neural translation with dictionary & POS alternatives (GTX free endpoint).',
    supportsContext: false,
    maxChars: MAX_SELECTION_TRANSLATION_CHARS,
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow AI',
    shortName: 'SiliconFlow',
    badge: 'AI Free',
    description: 'Context-aware LLM translation via SiliconFlow (Qwen2.5 / GLM-4 / DeepSeek free models).',
    supportsContext: true,
    maxChars: MAX_SELECTION_TRANSLATION_CHARS,
  },
  {
    id: 'mymemory',
    name: 'MyMemory',
    shortName: 'MyMemory',
    badge: 'Free Community',
    description: 'Translated.net human + MT translation memory with smart sentence chunking.',
    supportsContext: false,
    maxChars: MAX_SELECTION_TRANSLATION_CHARS,
  },
  {
    id: 'libretranslate',
    name: 'LibreTranslate / Lingva',
    shortName: 'Libre',
    badge: 'Free',
    description: 'Open-source translation mirrors with zero-key public fallback.',
    supportsContext: false,
    maxChars: MAX_SELECTION_TRANSLATION_CHARS,
  },
  {
    id: 'microsoft',
    name: 'Microsoft Edge Translate',
    shortName: 'MS Edge',
    badge: 'Free',
    description: 'High-fluency neural translation fallback for conversational & technical text.',
    supportsContext: false,
    maxChars: MAX_SELECTION_TRANSLATION_CHARS,
  },
] as const;

export const TRANSLATION_ENGINE_SHORT_LABELS: Readonly<Record<string, string>> = Object.fromEntries(
  TRANSLATION_ENGINE_CATALOG.map((engine) => [engine.id, engine.shortName]),
);

export const SUPPORTED_TRANSLATION_ENGINES = new Set<string>(TRANSLATION_ENGINE_CATALOG.map((engine) => engine.id));

/** Normalize an untrusted engine identifier to a supported TranslationEngineId (defaults to "google"). */
export function normalizeTranslationEngine(
  engine: unknown,
  fallback: TranslationEngineId = DEFAULT_TRANSLATION_ENGINE,
): TranslationEngineId {
  const normalized = typeof engine === 'string' ? engine.trim().toLowerCase() : '';
  return SUPPORTED_TRANSLATION_ENGINES.has(normalized) ? (normalized as TranslationEngineId) : fallback;
}

export const SUPPORTED_LANGUAGES = [
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt' },
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'zh', label: 'Chinese', nativeLabel: '中文' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский' },
] as const;

export type SupportedLanguageCode = (typeof SUPPORTED_LANGUAGES)[number]['code'];

export type SelectableLanguageCode = 'en' | 'vi';

export function isSelectableLanguageCode(value: unknown): value is SelectableLanguageCode {
  return value === 'en' || value === 'vi';
}

export const SELECTABLE_LANGUAGES = SUPPORTED_LANGUAGES.filter((language) => isSelectableLanguageCode(language.code));

/** Keep the saved value available for display alongside the current choices. */
export function getLanguageOptions(currentValue?: string): readonly (typeof SUPPORTED_LANGUAGES)[number][] {
  const saved =
    currentValue && !isSelectableLanguageCode(currentValue)
      ? SUPPORTED_LANGUAGES.find((language) => language.code === currentValue)
      : undefined;
  return saved ? [saved, ...SELECTABLE_LANGUAGES] : SELECTABLE_LANGUAGES;
}

export const SUPPORTED_LANGUAGE_CODES = new Set<string>(SUPPORTED_LANGUAGES.map((language) => language.code));

export function isSupportedLanguageCode(value: unknown): value is SupportedLanguageCode {
  return typeof value === 'string' && SUPPORTED_LANGUAGE_CODES.has(value.trim().toLowerCase());
}

export const SPEECH_LOCALES: Readonly<Record<string, string>> = {
  vi: 'vi-VN',
  en: 'en-US',
  ja: 'ja-JP',
  ko: 'ko-KR',
  fr: 'fr-FR',
  es: 'es-ES',
  de: 'de-DE',
  zh: 'zh-CN',
  it: 'it-IT',
  pt: 'pt-PT',
  ru: 'ru-RU',
};

/** Resolve a short ISO language code (e.g. "ja") to its BCP-47 speech synthesis locale ("ja-JP"). */
export function resolveSpeechLocale(language?: string, preferredEnglishAccent?: 'US' | 'UK'): string {
  const code = language?.trim().toLowerCase() || 'en';
  if (code === 'en' && preferredEnglishAccent === 'UK') {
    return 'en-GB';
  }
  return SPEECH_LOCALES[code] || language?.trim() || 'en-US';
}

export const SUBTITLE_LANGUAGE_MODES: readonly SubtitleLanguageMode[] = [
  'original',
  'target',
  'bilingual',
  'multilingual',
  'blur',
];

export const SUBTITLE_SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5] as const;
export const SUBTITLE_FONT_SIZES: readonly SubtitleFontSize[] = ['sm', 'md', 'lg'];
