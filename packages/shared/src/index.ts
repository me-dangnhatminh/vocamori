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
  { code: "it", label: "Italian", nativeLabel: "Italiano" },
  { code: "pt", label: "Portuguese", nativeLabel: "Português" },
  { code: "ru", label: "Russian", nativeLabel: "Русский" },
] as const;

/** Subtitle language display modes: 1 language (original or target), bilingual (2 lines), multilingual (3+ lines), or blurred target. */
export type SubtitleLanguageMode =
  | "original"
  | "target"
  | "bilingual"
  | "multilingual"
  | "blur";

export const SUBTITLE_LANGUAGE_MODES: readonly SubtitleLanguageMode[] = [
  "original", "target", "bilingual", "multilingual", "blur",
];
export const SUBTITLE_SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5] as const;
export type PlaybackSpeed = (typeof SUBTITLE_SPEED_OPTIONS)[number];

export interface SubtitleConfiguration {
  languageMode: SubtitleLanguageMode;
  playbackRate: number;
  secondaryLanguages: string[];
  autoPause: boolean;
  loopCue: boolean;
  fontSize: "sm" | "md" | "lg";
}

/** Canonical subtitle cue model for Learning Center YouTube videos. */
export interface LearningSubtitleCue {
  id: string;
  index: number;
  startMs: number;
  endMs: number;
  timestampLabel: string;
  sourceText: string;
  translations: Record<string, string>;
  grammarNote?: string;
  keyWords?: string[];
}

/** Learning Center YouTube video lesson metadata. */
export interface LearningVideoLesson {
  id: string;
  youtubeId: string;
  title: string;
  channel: string;
  level: "A2" | "B1" | "B2" | "C1";
  durationLabel: string;
  topic: string;
  sourceLanguage: string;
  cues: LearningSubtitleCue[];
}

/** Token diff item used by both Shadowing and Dictation evaluation engines. */
export interface PracticeTokenDiff {
  expected: string;
  actual: string;
  status: "correct" | "close" | "wrong" | "missing" | "extra";
  similarity: number;
}

/** Result returned by Shadowing evaluation. */
export interface ShadowingEvaluationResult {
  accuracyScore: number;
  overallScore: number;
  tokens: PracticeTokenDiff[];
  feedback: string;
  wordsToPractice: string[];
}

/** Result returned by Dictation evaluation. */
export interface DictationEvaluationResult {
  accuracyScore: number;
  isExactMatch: boolean;
  tokens: PracticeTokenDiff[];
  correctCount: number;
  totalCount: number;
  hintNextWord?: string;
}

function normalizeToken(token: string): string {
  return token
    .normalize("NFC")
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function sentenceTokens(sentence: string): string[] {
  return sentence.split(/\s+/).filter(token => normalizeToken(token).length > 0);
}

/** Align tokens in order so an insertion does not mark every later word wrong. */
function alignPracticeTokens(expected: string[], actual: string[]): PracticeTokenDiff[] {
  const rows = expected.length + 1;
  const cols = actual.length + 1;
  const cost: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
  for (let i = 1; i < rows; i++) cost[i]![0] = i;
  for (let j = 1; j < cols; j++) cost[0]![j] = j;

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const sim = tokenSimilarity(expected[i - 1]!, actual[j - 1]!);
      const substitute = sim >= 0.88 ? 0 : sim >= 0.72 ? 0.4 : 1;
      cost[i]![j] = Math.min(
        cost[i - 1]![j - 1]! + substitute,
        cost[i - 1]![j]! + 1,
        cost[i]![j - 1]! + 1,
      );
    }
  }

  const aligned: PracticeTokenDiff[] = [];
  let i = expected.length;
  let j = actual.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const sim = tokenSimilarity(expected[i - 1]!, actual[j - 1]!);
      const substitute = sim >= 0.88 ? 0 : sim >= 0.72 ? 0.4 : 1;
      if (Math.abs(cost[i]![j]! - cost[i - 1]![j - 1]! - substitute) < 0.0001) {
        aligned.push({
          expected: expected[i - 1]!, actual: actual[j - 1]!, similarity: sim,
          status: sim >= 0.88 ? "correct" : sim >= 0.72 ? "close" : "wrong",
        });
        i--; j--;
        continue;
      }
    }
    if (j > 0 && Math.abs(cost[i]![j]! - cost[i]![j - 1]! - 1) < 0.0001) {
      aligned.push({ expected: "", actual: actual[j - 1]!, status: "extra", similarity: 0 });
      j--;
    } else {
      aligned.push({ expected: expected[i - 1]!, actual: "", status: "missing", similarity: 0 });
      i--;
    }
  }
  return aligned.reverse();
}

/** Compute normalized Levenshtein similarity in [0, 1] between two tokens. */
export function tokenSimilarity(a: string, b: string): number {
  const s1 = normalizeToken(a);
  const s2 = normalizeToken(b);
  if (!s1 && !s2) return 1;
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;

  const rows = s1.length + 1;
  const cols = s2.length + 1;
  const dist: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
  for (let i = 0; i < rows; i++) dist[i]![0] = i;
  for (let j = 0; j < cols; j++) dist[0]![j] = j;

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      dist[i]![j] = Math.min(
        dist[i - 1]![j]! + 1,
        dist[i]![j - 1]! + 1,
        dist[i - 1]![j - 1]! + cost,
      );
    }
  }
  const maxLen = Math.max(s1.length, s2.length);
  return Number((1 - dist[s1.length]![s2.length]! / maxLen).toFixed(2));
}

/**
 * Evaluate the text match of a shadowing transcript. This does not measure
 * pronunciation or fluency: those require audio analysis.
 */
export function evaluateShadowingAttempt(
  expectedSentence: string,
  spokenTranscript: string,
): ShadowingEvaluationResult {
  const expectedRaw = sentenceTokens(expectedSentence);
  const actualRaw = sentenceTokens(spokenTranscript);
  const tokens = alignPracticeTokens(expectedRaw, actualRaw);
  const total = Math.max(1, expectedRaw.length, actualRaw.length);
  const accuracyScore = Math.round(tokens.reduce((sum, token) =>
    sum + (token.status === "correct" ? 1 : token.status === "close" ? 0.5 : 0), 0) / total * 100);
  const overallScore = accuracyScore;
  const wordsToPractice = [...new Set(tokens
    .filter(token => token.status !== "correct")
    .map(token => normalizeToken(token.expected || token.actual))
    .filter(Boolean))].slice(0, 5);

  let feedback = "Transcript matches this cue. Try another sentence.";
  if (overallScore < 60) {
    feedback = "Listen again at a slower speed, then compare your transcript.";
  } else if (overallScore < 85) {
    feedback = `Check these words: ${wordsToPractice.slice(0, 3).join(", ")}.`;
  }

  return {
    accuracyScore,
    overallScore,
    tokens,
    feedback,
    wordsToPractice,
  };
}

/**
 * Evaluate a user's typed Dictation input against the expected subtitle cue.
 * Follows VID-054: ignores punctuation differences by default and highlights minor typos vs missing words.
 */
export function evaluateDictationAttempt(
  expectedSentence: string,
  typedInput: string,
): DictationEvaluationResult {
  const expectedRaw = sentenceTokens(expectedSentence);
  const actualRaw = sentenceTokens(typedInput);
  const tokens = alignPracticeTokens(expectedRaw, actualRaw);
  const correctCount = tokens.filter(token => token.status === "correct").length;
  const totalCount = expectedRaw.length;
  const denominator = Math.max(1, expectedRaw.length, actualRaw.length);
  const accuracyScore = Math.round(tokens.reduce((sum, token) =>
    sum + (token.status === "correct" ? 1 : token.status === "close" ? 0.5 : 0), 0) / denominator * 100);
  const isExactMatch = expectedRaw.length > 0 && tokens.every(token => token.status === "correct");
  const hintNextWord = tokens.find(token => token.status !== "correct" && token.expected)?.expected;

  return {
    accuracyScore,
    isExactMatch,
    tokens,
    correctCount,
    totalCount,
    hintNextWord,
  };
}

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
  deck: string;
  lemma?: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  ownerId?: string | null;
  translation?: string;
  phonetic?: string;
  partOfSpeech?: string;
  timestampMs?: number;
  srs?: WordReviewStats;
}

export interface SavedSentence {
  id: string;
  sourceText: string;
  translatedText: string;
  sourceLanguage: string;
  targetLanguage: string;
  sourceUrl: string;
  timestampMs: number | null;
  savedAt: number;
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
