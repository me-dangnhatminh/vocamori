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

const SPEECH_LOCALES: Readonly<Record<string, string>> = {
  vi: "vi-VN", en: "en-US", ja: "ja-JP", ko: "ko-KR", fr: "fr-FR",
  es: "es-ES", de: "de-DE", zh: "zh-CN", it: "it-IT", pt: "pt-PT", ru: "ru-RU",
};

export function resolveSpeechLocale(language?: string): string {
  const code = language?.trim().toLowerCase() || "en";
  return SPEECH_LOCALES[code] || language?.trim() || "en-US";
}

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

/** Normalize the two legacy names without changing a current Deck setting. */
export function normalizeLegacyDeckSettings(value: Record<string, unknown>): Record<string, unknown> {
  const settings = { ...value };
  if (!("vocabularyDecks" in settings)) {
    if ("vocabularyDesks" in settings) settings.vocabularyDecks = settings.vocabularyDesks;
    else if ("vocabularyBooks" in settings) settings.vocabularyDecks = settings.vocabularyBooks;
  }
  if (!("activeDeck" in settings)) {
    if ("activeDesk" in settings) settings.activeDeck = settings.activeDesk;
    else if ("activeBook" in settings) settings.activeDeck = settings.activeBook;
  }
  delete settings.vocabularyDesks;
  delete settings.vocabularyBooks;
  delete settings.activeDesk;
  delete settings.activeBook;
  return settings;
}

export function deriveLemmaCandidates(word: string): string[] {
  const lower = word.toLowerCase();
  const candidates = new Set<string>([word, lower]);
  if (lower.length > 4) {
    if (lower.endsWith("ies")) candidates.add(lower.slice(0, -3) + "y");
    if (lower.endsWith("ves")) {
      candidates.add(lower.slice(0, -3) + "f");
      candidates.add(lower.slice(0, -3) + "fe");
    }
    if (lower.endsWith("ing") && lower.length > 5) {
      const stem = lower.slice(0, -3);
      candidates.add(stem);
      candidates.add(stem + "e");
      if (/(.)\1$/.test(stem)) candidates.add(stem.slice(0, -1));
    }
    if (lower.endsWith("ed") && lower.length > 4) {
      const stem = lower.slice(0, -2);
      candidates.add(stem);
      candidates.add(lower.slice(0, -1));
      if (/(.)\1$/.test(stem)) candidates.add(stem.slice(0, -1));
    }
    if (lower.endsWith("ly") && lower.length > 4) {
      candidates.add(lower.slice(0, -2));
      if (lower.endsWith("ily")) candidates.add(lower.slice(0, -3) + "y");
    }
    if (lower.endsWith("es")) candidates.add(lower.slice(0, -2));
  }
  if (lower.endsWith("s") && !lower.endsWith("ss") && lower.length > 3) candidates.add(lower.slice(0, -1));
  return [...candidates].filter(Boolean);
}

export function lemmatizeEnglishWord(raw: string): string {
  const word = raw.toLowerCase().replace(/[^a-z'-]/g, "");
  if (word.length <= 3) return word;
  const candidates = new Set(deriveLemmaCandidates(word));
  const pick = (candidate: string) => candidates.has(candidate) ? candidate : word;
  if (word.endsWith("ies") && word.length > 4) return pick(word.slice(0, -3) + "y");
  if (word.endsWith("ves") && word.length > 4) return pick(word.slice(0, -3) + "f");
  if (word.endsWith("ing") && word.length > 5) {
    const stem = word.slice(0, -3);
    return pick(/(.)\1$/.test(stem) ? stem.slice(0, -1) : stem);
  }
  if (word.endsWith("ed") && word.length > 4) {
    const stem = word.slice(0, -2);
    return pick(/(.)\1$/.test(stem) ? stem.slice(0, -1) : stem);
  }
  if (word.endsWith("es") && /(sh|ch|x|s|z)es$/.test(word)) return pick(word.slice(0, -2));
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us") && !word.endsWith("is")) return pick(word.slice(0, -1));
  return word;
}

export function analyzeSourceText(text: string): TextAnalysisSummary {
  const words = text.match(/[\p{L}\p{M}'’-]+/gu) || [];
  const sentences = text.split(/(?<=[.!?。！？])\s+/u).filter(Boolean);
  const avgWordLen = words.length
    ? words.reduce((sum, w) => sum + w.length, 0) / words.length
    : 0;
  const estimatedLevel: "A1-A2" | "B1-B2" | "C1-C2" =
    avgWordLen >= 6.2 || words.length >= 28 ? "C1-C2" : avgWordLen >= 4.8 || words.length >= 14 ? "B1-B2" : "A1-A2";

  const stopWords = new Set([
    "the", "and", "that", "have", "for", "not", "with", "you", "this", "but", "his",
    "from", "they", "say", "her", "she", "will", "one", "all", "would", "there", "their",
    "what", "out", "about", "who", "get", "which", "when", "make", "can", "like", "time",
    "just", "him", "know", "take", "into", "year", "your", "some", "could", "them", "see",
    "other", "than", "then", "now", "look", "only", "come", "its", "over", "think", "also",
    "was", "were", "are", "been", "has", "had", "way", "tell",
  ]);

  const seen = new Set<string>();
  const keyTerms: Array<{ word: string; lemma: string; role: string; note: string }> = [];
  for (const token of words) {
    const lower = token.toLocaleLowerCase();
    if (lower.length < 5 || stopWords.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    const lemma = lemmatizeEnglishWord(lower);
    const role = lower.endsWith("ly")
      ? "Adverb"
      : lower.endsWith("tion") || lower.endsWith("ment") || lower.endsWith("ness") || lower.endsWith("ence") || lower.endsWith("ance")
      ? "Noun"
      : lower.endsWith("ive") || lower.endsWith("ous") || lower.endsWith("ful") || lower.endsWith("able") || lower.endsWith("tle")
      ? "Adjective"
      : lower.endsWith("ing") || lower.endsWith("ed")
      ? "Verb form"
      : "Core term";
    keyTerms.push({
      word: token,
      lemma,
      role,
      note: lemma !== lower ? `Base form: "${lemma}"` : `High-utility ${role.toLowerCase()}`,
    });
    if (keyTerms.length >= 5) break;
  }

  const grammarPatterns: Array<{ pattern: string; explanation: string }> = [];
  if (/\bthere\s+(?:is|are|was|were)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: "There + be (Existential clause)",
      explanation: "Introduces the existence or presence of a state, idea, or distinction.",
    });
  }
  if (/\b(?:have|has|had)\s+\w+(?:ed|en)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: "Perfect Aspect (have/has + V-ed)",
      explanation: "Connects a past action or experience to the present moment.",
    });
  }
  if (/\b(?:although|however|despite|while|whereas|yet)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: "Contrastive Discourse Marker",
      explanation: "Signals a contrast or nuanced concession between two clauses.",
    });
  }
  if (/\b(?:in the way|the way that|how)\b/i.test(text)) {
    grammarPatterns.push({
      pattern: "Manner Relative Clause",
      explanation: "Describes how an action is performed ('in the way [that] + clause').",
    });
  }
  if (!grammarPatterns.length && words.length > 3) {
    grammarPatterns.push({
      pattern: sentences.length > 1 ? "Multi-clause Discourse" : "Declarative Clause Structure",
      explanation: `Contains ${words.length} words across ${sentences.length || 1} sentence(s) (${estimatedLevel} complexity).`,
    });
  }

  return {
    wordCount: words.length,
    sentenceCount: Math.max(1, sentences.length),
    estimatedLevel,
    keyTerms,
    grammarPatterns,
  };
}
