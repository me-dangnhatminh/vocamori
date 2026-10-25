/** Public shape returned by the session API and stored by the extension. */
export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt?: number;
  email?: string;
  userId: string;
}

/** Supported translation engine identifiers across web and extension. */
export type TranslationEngineId =
  | "google"
  | "siliconflow"
  | "mymemory"
  | "libretranslate"
  | "microsoft";

/** Metadata describing a translation engine for UI selection and diagnostics. */
export interface TranslationEngineMeta {
  id: TranslationEngineId;
  name: string;
  badge: "Free" | "AI Free" | "Free Community";
  description: string;
  supportsContext: boolean;
  maxChars: number;
}

export const TRANSLATION_ENGINE_CATALOG: readonly TranslationEngineMeta[] = [
  {
    id: "google",
    name: "Google Translate",
    badge: "Free",
    description: "Fast neural translation with dictionary & POS alternatives (GTX free endpoint).",
    supportsContext: false,
    maxChars: 2000,
  },
  {
    id: "siliconflow",
    name: "SiliconFlow AI",
    badge: "AI Free",
    description: "Context-aware LLM translation via SiliconFlow (Qwen2.5 / GLM-4 / DeepSeek free models).",
    supportsContext: true,
    maxChars: 2000,
  },
  {
    id: "mymemory",
    name: "MyMemory",
    badge: "Free Community",
    description: "Translated.net human + MT translation memory with smart sentence chunking.",
    supportsContext: false,
    maxChars: 2000,
  },
  {
    id: "libretranslate",
    name: "LibreTranslate / Lingva",
    badge: "Free",
    description: "Open-source translation mirrors with zero-key public fallback.",
    supportsContext: false,
    maxChars: 2000,
  },
  {
    id: "microsoft",
    name: "Microsoft Edge Translate",
    badge: "Free",
    description: "High-fluency neural translation fallback for conversational & technical text.",
    supportsContext: false,
    maxChars: 2000,
  },
] as const;

export const SUPPORTED_TRANSLATION_ENGINES = new Set<string>(
  TRANSLATION_ENGINE_CATALOG.map(engine => engine.id),
);

export const SUPPORTED_LANGUAGES = [
  { code: "vi", label: "Vietnamese", nativeLabel: "Tiếng Việt" },
  { code: "en", label: "English", nativeLabel: "English" },
  { code: "ja", label: "Japanese", nativeLabel: "日本語" },
  { code: "ko", label: "Korean", nativeLabel: "한국어" },
  { code: "fr", label: "French", nativeLabel: "Français" },
  { code: "es", label: "Spanish", nativeLabel: "Español" },
  { code: "de", label: "German", nativeLabel: "Deutsch" },
  { code: "zh", label: "Chinese", nativeLabel: "中文" },
] as const;

/** Spaced Repetition (SRS) review state attached to saved words. */
export interface WordReviewStats {
  stage?: "new" | "learning" | "review" | "mastered";
  intervalDays?: number;
  easeFactor?: number;
  reps?: number;
  lapses?: number;
  dueAt?: number;
  lastReviewedAt?: number;
}

/** Public vocabulary shape exchanged between the API and extension. */
export interface SavedWord {
  id?: string;
  word: string;
  context: string;
  url: string;
  savedAt: number;
  book: string;
  ownerId?: string | null;
  translation?: string;
  phonetic?: string;
  partOfSpeech?: string;
  srs?: WordReviewStats;
}

/** Grammatical & morphological analysis returned for deep learning views. */
export interface TextAnalysisSummary {
  wordCount: number;
  sentenceCount: number;
  estimatedLevel: "A1-A2" | "B1-B2" | "C1-C2";
  keyTerms: Array<{
    word: string;
    lemma: string;
    role: string;
    note: string;
  }>;
  grammarPatterns: Array<{
    pattern: string;
    explanation: string;
  }>;
}
