/**
 * @lingora/shared/types — Canonical Cross-Platform Domain Models & Data Contracts
 * Pure TypeScript definitions shared across Web, Extension, and Backend APIs.
 */

/** Generic key-value record used for untyped payloads and storage bags. */
export type DataRecord = Record<string, unknown>;

/** Public shape returned by the session API and stored by Web & Extension. */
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

/** Supported language descriptor. */
export interface LanguageOption {
  readonly code: string;
  readonly label: string;
  readonly nativeLabel: string;
}

/** Subtitle language display modes: 1 language (original or target), bilingual (2 lines), multilingual (3+ lines), or blurred target. */
export type SubtitleLanguageMode =
  | "original"
  | "target"
  | "bilingual"
  | "multilingual"
  | "blur";

export type SubtitleFontSize = "sm" | "md" | "lg";

export interface SubtitleConfiguration {
  languageMode: SubtitleLanguageMode;
  playbackRate: number;
  secondaryLanguages: string[];
  autoPause: boolean;
  loopCue: boolean;
  fontSize: SubtitleFontSize;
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

/** Spaced Repetition (SRS) learning stage. */
export type ReviewStage = "new" | "learning" | "review" | "mastered";

/** Spaced Repetition (SM-2) review grade. */
export type ReviewGrade = "again" | "hard" | "good" | "easy";

/** Spaced Repetition (SRS) review state attached to saved words (API contract). */
export interface WordReviewStats {
  stage?: ReviewStage;
  intervalDays?: number;
  easeFactor?: number;
  reps?: number;
  lapses?: number;
  dueAt?: number;
  lastReviewedAt?: number;
}

/** Concrete SRS record returned by SM-2 calculation and persisted in local/remote state. */
export interface SrsRecord {
  stage: ReviewStage;
  intervalDays: number;
  easeFactor: number;
  reps: number;
  lapses: number;
  dueAt: number;
  lastReviewedAt: number;
}

/** Public vocabulary shape exchanged between the API, Web Learning Center, and Extension. */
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

/** Public saved sentence shape exchanged between the API, Web Learning Center, and Extension. */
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

/** Deck summary returned by `/api/decks`. */
export interface DeckSummary {
  id?: string;
  name: string;
  wordCount: number;
  isDefault?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

/** Offline queue item for a sentence waiting to be synced to the server. */
export interface PendingSentence extends Omit<SavedSentence, "id"> {
  clientMutationId: string;
  ownerId?: string | null;
}

/** Offline queue item for a vocabulary deletion waiting to be synced to the server. */
export interface PendingDeletion {
  id?: string;
  word: string;
  ownerId: string | null;
  deletedAt: number;
}

/** Offline queue item for an SRS review grade waiting to be synced to the server. */
export interface PendingReview {
  wordId: string;
  word: string;
  grade: ReviewGrade;
  clientMutationId: string;
  reviewedAt: number;
  ownerId: string;
}

/** Local vocabulary cache structure indexed by userId. */
export interface WordCache {
  userId: string;
  words: SavedWord[];
  cachedAt: number;
  terms?: string[];
  termsCachedAt?: number;
}

export type PracticeTokenStatus = "correct" | "close" | "wrong" | "missing" | "extra";

/** Token diff item used by both Shadowing and Dictation evaluation engines. */
export interface PracticeTokenDiff {
  expected: string;
  actual: string;
  status: PracticeTokenStatus;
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

export interface TextAnalysisKeyTerm {
  word: string;
  lemma: string;
  role: string;
  note: string;
}

export interface TextAnalysisGrammarPattern {
  pattern: string;
  explanation: string;
}

/** Grammatical & morphological analysis returned for deep learning views. */
export interface TextAnalysisSummary {
  wordCount: number;
  sentenceCount: number;
  estimatedLevel: "A1-A2" | "B1-B2" | "C1-C2";
  keyTerms: TextAnalysisKeyTerm[];
  grammarPatterns: TextAnalysisGrammarPattern[];
}
