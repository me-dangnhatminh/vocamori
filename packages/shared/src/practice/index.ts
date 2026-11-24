/**
 * @lingora/shared/practice — Shadowing, Dictation, Token Alignment & Active Recall Masking
 */

import { CJK_CHAR } from "../linguistics/index.ts";
import { escapeRegExp } from "../utils/index.ts";
import type {
  DictationEvaluationResult,
  PracticeTokenDiff,
  ShadowingEvaluationResult,
} from "../types/index.ts";

function normalizeToken(token: string): string {
  return token
    .normalize("NFC")
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function sentenceTokens(sentence: string, locale: string): string[] {
  if (CJK_CHAR.test(sentence)) {
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      return Array.from(new Intl.Segmenter(locale, { granularity: "word" }).segment(sentence))
        .filter(part => part.isWordLike)
        .map(part => part.segment);
    }
    // Keep Latin words together, but split unspaced CJK into individual characters
    // when the runtime does not support word segmentation.
    return sentence.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{M}\p{N}]+/gu) || [];
  }
  return sentence.split(/\s+/).filter(token => normalizeToken(token).length > 0);
}

function practiceLocale(expected: string, actual: string): string {
  return /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(expected + actual) ? "ja" : "zh";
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

/** Align tokens in order so an insertion does not mark every later word wrong. */
export function alignPracticeTokens(
  expected: readonly string[],
  actual: readonly string[],
): PracticeTokenDiff[] {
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
          expected: expected[i - 1]!,
          actual: actual[j - 1]!,
          similarity: sim,
          status: sim >= 0.88 ? "correct" : sim >= 0.72 ? "close" : "wrong",
        });
        i--;
        j--;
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

/**
 * Evaluate the text match of a shadowing transcript.
 */
export function evaluateShadowingAttempt(
  expectedSentence: string,
  spokenTranscript: string,
): ShadowingEvaluationResult {
  const locale = practiceLocale(expectedSentence, spokenTranscript);
  const expectedRaw = sentenceTokens(expectedSentence, locale);
  const actualRaw = sentenceTokens(spokenTranscript, locale);
  const tokens = alignPracticeTokens(expectedRaw, actualRaw);
  const total = Math.max(1, expectedRaw.length, actualRaw.length);
  const accuracyScore = Math.round(
    (tokens.reduce(
      (sum, token) => sum + (token.status === "correct" ? 1 : token.status === "close" ? 0.5 : 0),
      0,
    ) /
      total) *
      100,
  );
  const overallScore = accuracyScore;
  const wordsToPractice = [
    ...new Set(
      tokens
        .filter(token => token.status !== "correct")
        .map(token => normalizeToken(token.expected || token.actual))
        .filter(Boolean),
    ),
  ].slice(0, 5);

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
 */
export function evaluateDictationAttempt(
  expectedSentence: string,
  typedInput: string,
): DictationEvaluationResult {
  const locale = practiceLocale(expectedSentence, typedInput);
  const expectedRaw = sentenceTokens(expectedSentence, locale);
  const actualRaw = sentenceTokens(typedInput, locale);
  const tokens = alignPracticeTokens(expectedRaw, actualRaw);
  const correctCount = tokens.filter(token => token.status === "correct").length;
  const totalCount = expectedRaw.length;
  const denominator = Math.max(1, expectedRaw.length, actualRaw.length);
  const accuracyScore = Math.round(
    (tokens.reduce(
      (sum, token) => sum + (token.status === "correct" ? 1 : token.status === "close" ? 0.5 : 0),
      0,
    ) /
      denominator) *
      100,
  );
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

/**
 * Mask every occurrence of a target word in its context sentence with `_____` (or custom placeholder).
 * - For Latin/alphabetic words: enforces whole-word boundaries so "learn" does not mask inside "relearn".
 * - For CJK words (Japanese/Chinese): allows direct match inside unspaced CJK sentences.
 */
export function maskWordInContext(
  word: string,
  context: string,
  placeholder = "_____",
): string | null {
  const needle = String(word || "").normalize("NFC").trim();
  const normalized = String(context || "").normalize("NFC");
  if (!needle || !normalized) return null;

  const isCjkWord = CJK_CHAR.test(needle);
  const matches = normalized.matchAll(new RegExp(escapeRegExp(needle), "giu"));
  let result = "";
  let lastEnd = 0;
  let found = false;
  for (const match of matches) {
    const index = match.index;
    const end = index + match[0].length;
    const before = Array.from(normalized.slice(0, index)).at(-1) || "";
    const after = Array.from(normalized.slice(end))[0] || "";
    if (!isCjkWord && (/[\p{L}\p{M}\p{N}]/u.test(before) || /[\p{L}\p{M}\p{N}]/u.test(after))) continue;
    result += normalized.slice(lastEnd, index) + placeholder;
    lastEnd = end;
    found = true;
  }
  return found ? result + normalized.slice(lastEnd) : null;
}

/** Show word length and punctuation without placing the answer's letters in the rendered prompt. */
export function maskDictationPrompt(text: string, revealFirstLetter = false): string {
  let firstLetterShown = false;
  return [...text]
    .map(char => {
      if (!/[\p{L}\p{M}]/u.test(char)) return char;
      if (revealFirstLetter && !firstLetterShown && /\p{L}/u.test(char)) {
        firstLetterShown = true;
        return char;
      }
      return "•";
    })
    .join("");
}
