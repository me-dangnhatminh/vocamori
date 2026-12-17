/**
 * @vocamori/shared/srs — SM-2 Spaced Repetition Scheduling, Due Checking & Active Recall Queue
 */

import { isRecord } from '../utils/index.ts';
import { maskWordInContext } from '../practice/index.ts';
import type { ReviewGrade, SavedWord, SrsRecord, WordReviewStats } from '../types/index.ts';

export const REVIEW_GRADES = ['again', 'hard', 'good', 'easy'] as const;
export const REVIEW_GRADE_LABELS: Record<ReviewGrade, string> = {
  again: 'Again',
  hard: 'Hard',
  good: 'Good',
  easy: 'Easy',
};

export type RecallMode = 'flashcard' | 'recall' | 'dictation' | 'quiz';
export type RecallScope = 'dueOnly' | 'dueNew' | 'all';
export type RecallOrder = 'priority' | 'sequential' | 'random';
export type RecallDirection = 'envi' | 'vien';
export type RecallLimit = number | 'all';
export const MIN_RECALL_LIMIT = 1;
export const MAX_RECALL_LIMIT = 500;
export const ALL_RECALL_MODES: readonly RecallMode[] = ['flashcard', 'recall', 'dictation', 'quiz'];

export interface RecallSettings {
  order: RecallOrder;
  scope: RecallScope;
  mode: RecallMode;
  modes?: RecallMode[];
  limit: RecallLimit;
  direction: RecallDirection;
}

export const DEFAULT_RECALL_SETTINGS: RecallSettings = {
  order: 'priority',
  scope: 'dueNew',
  mode: 'flashcard',
  limit: 10,
  direction: 'envi',
};

/** Read a confirmed word schedule without replacing local progress on malformed responses. */
export function parseReviewSchedule(value: unknown, wordId: string): SrsRecord | null {
  if (!isRecord(value) || (value.wordId !== undefined && value.wordId !== wordId)) return null;
  const { stage, intervalDays, easeFactor, reps, lapses } = value;
  const dueAt = typeof value.dueAt === 'string' ? Date.parse(value.dueAt) : value.dueAt;
  const lastReviewedAt =
    typeof value.lastReviewedAt === 'string' ? Date.parse(value.lastReviewedAt) : value.lastReviewedAt;
  if (
    (stage !== 'review' && stage !== 'mastered' && stage !== 'learning') ||
    typeof intervalDays !== 'number' ||
    !Number.isInteger(intervalDays) ||
    intervalDays < 0 ||
    typeof easeFactor !== 'number' ||
    !Number.isFinite(easeFactor) ||
    easeFactor < 1.3 ||
    easeFactor > 9.99 ||
    typeof reps !== 'number' ||
    !Number.isInteger(reps) ||
    reps < 0 ||
    typeof lapses !== 'number' ||
    !Number.isInteger(lapses) ||
    lapses < 0 ||
    typeof dueAt !== 'number' ||
    !Number.isFinite(new Date(dueAt).getTime()) ||
    typeof lastReviewedAt !== 'number' ||
    !Number.isFinite(new Date(lastReviewedAt).getTime())
  )
    return null;
  return { stage, intervalDays, easeFactor, reps, lapses, dueAt, lastReviewedAt };
}

/** Compute the next SM-2 review state for a word given a review grade. */
export function computeSm2Review(
  prev: WordReviewStats | SrsRecord | undefined,
  grade: ReviewGrade,
  now = Date.now(),
): SrsRecord {
  const ease = prev?.easeFactor ?? 2.5;
  // SQL stores ease as numeric(4,2); integer hundredths avoid binary tie errors.
  const easeHundredths = Math.round(ease * 100);
  const reps = prev?.reps ?? 0;
  const lapses = prev?.lapses ?? 0;
  const prevInterval = prev?.intervalDays ?? 0;

  if (grade === 'again') {
    return {
      stage: 'learning',
      intervalDays: 0,
      easeFactor: Math.max(130, easeHundredths - 20) / 100,
      reps: 0,
      lapses: lapses + 1,
      dueAt: now + 10 * 60 * 1000, // 10 minutes
      lastReviewedAt: now,
    };
  }
  if (grade === 'hard') {
    const nextInterval = reps === 0 ? 1 : Math.max(1, Math.round((prevInterval * 12) / 10));
    return {
      stage: nextInterval >= 14 ? 'mastered' : 'review',
      intervalDays: nextInterval,
      easeFactor: Math.max(130, easeHundredths - 15) / 100,
      reps: reps + 1,
      lapses,
      dueAt: now + nextInterval * 86400000,
      lastReviewedAt: now,
    };
  }
  if (grade === 'good') {
    const nextInterval =
      reps === 0 ? 1 : reps === 1 ? 3 : Math.max(2, Math.round((prevInterval * easeHundredths) / 100));
    return {
      stage: nextInterval >= 14 ? 'mastered' : 'review',
      intervalDays: nextInterval,
      easeFactor: easeHundredths / 100,
      reps: reps + 1,
      lapses,
      dueAt: now + nextInterval * 86400000,
      lastReviewedAt: now,
    };
  }
  // easy
  const nextInterval =
    reps === 0 ? 4 : Math.max(4, Math.round((Math.max(prevInterval, 2) * easeHundredths * 13) / 1000));
  return {
    stage: nextInterval >= 10 ? 'mastered' : 'review',
    intervalDays: nextInterval,
    easeFactor: Math.min(999, easeHundredths + 15) / 100,
    reps: reps + 1,
    lapses,
    dueAt: now + nextInterval * 86400000,
    lastReviewedAt: now,
  };
}

/** Return the next review delay before applying the surface-specific formatting. */
export function reviewInterval(
  word: Pick<SavedWord, 'srs'>,
  grade: ReviewGrade,
  now = Date.now(),
): { value: number; unit: 'day' | 'minute' } {
  const next = computeSm2Review(word.srs, grade, now);
  return next.intervalDays > 0
    ? { value: next.intervalDays, unit: 'day' }
    : { value: Math.round((next.dueAt! - now) / 60000), unit: 'minute' };
}

/** Check whether a saved word is currently due for review. */
export function isWordDue(word: Pick<SavedWord, 'srs'>, now = Date.now()): boolean {
  return Boolean(word.srs && word.srs.stage !== 'new' && (word.srs.dueAt === undefined || word.srs.dueAt <= now));
}

/** Aggregate total, new, learning (due), and review/mastered (due) counts for a list of words. */
export function wordCounts(words: readonly SavedWord[], now = Date.now()) {
  return words.reduce(
    (counts, word) => {
      counts.total++;
      if (!word.srs || word.srs.stage === 'new') counts.new++;
      else if (isWordDue(word, now)) {
        if (word.srs.stage === 'learning') counts.learning++;
        else counts.due++;
      }
      return counts;
    },
    { total: 0, new: 0, learning: 0, due: 0 },
  );
}

/** Build the ordered study queue for Flashcard, Active Recall, Dictation, or Quick Quiz. */
export function recallQueue(
  words: readonly SavedWord[],
  settings: RecallSettings,
  now = Date.now(),
  random = Math.random,
): SavedWord[] {
  const seen = new Set<string>();
  const modes = settings.modes?.length ? settings.modes : [settings.mode];
  const quizCandidates = modes.includes('quiz') ? quizWordsByDeckAndLanguage(words) : new Map<string, Set<string>>();
  const candidates = words.filter((word) => {
    if (!word.id || seen.has(word.id)) return false;
    if (!modes.some((mode) => modeEligible(word, mode, quizCandidates))) return false;
    if (settings.scope === 'dueOnly' && !isWordDue(word, now)) return false;
    if (settings.scope === 'dueNew' && word.srs?.stage !== 'new' && word.srs && !isWordDue(word, now)) {
      return false;
    }
    seen.add(word.id);
    return true;
  });
  if (settings.order === 'priority') {
    const rank = (word: SavedWord) =>
      word.srs?.stage !== 'new' && isWordDue(word, now)
        ? word.srs?.stage === 'learning'
          ? 1
          : 0
        : word.srs?.stage === 'new' || !word.srs
          ? 2
          : 3;
    candidates.sort((a, b) => {
      const aRank = rank(a);
      const difference = aRank - rank(b);
      if (difference || aRank > 1) return difference;
      return (a.srs?.dueAt ?? Number.POSITIVE_INFINITY) - (b.srs?.dueAt ?? Number.POSITIVE_INFINITY);
    });
  } else if (settings.order === 'random') {
    for (let index = candidates.length - 1; index > 0; index--) {
      const swap = Math.floor(random() * (index + 1));
      [candidates[index], candidates[swap]] = [candidates[swap]!, candidates[index]!];
    }
  }
  return settings.limit === 'all' ? candidates : candidates.slice(0, settings.limit);
}

function quizGroup(word: SavedWord): string {
  return JSON.stringify([word.deck, word.targetLanguage || 'vi']);
}

function quizWordsByDeckAndLanguage(words: readonly SavedWord[]): Map<string, Set<string>> {
  const groups = new Map<string, Set<string>>();
  for (const word of words) {
    if (!word.id) continue;
    const group = quizGroup(word);
    const surfaces = groups.get(group) || new Set<string>();
    surfaces.add(word.word.normalize('NFC').toLocaleLowerCase());
    groups.set(group, surfaces);
  }
  return groups;
}

function modeEligible(word: SavedWord, mode: RecallMode, quizCandidates: Map<string, Set<string>>): boolean {
  if (mode === 'recall') return Boolean(maskWordInContext(word.word, word.context));
  if (mode === 'quiz') return (quizCandidates.get(quizGroup(word))?.size || 0) >= 2;
  return true;
}

/** Assign an eligible mode to each queued word, rotating through the selected modes. */
export function assignSessionModes(
  queue: readonly SavedWord[],
  words: readonly SavedWord[],
  settings: RecallSettings,
): RecallMode[] {
  const modes = settings.modes?.length ? settings.modes : [settings.mode];
  const quizCandidates = quizWordsByDeckAndLanguage(words);
  return queue.map((word, index) => {
    const eligible = modes.filter((mode) => modeEligible(word, mode, quizCandidates));
    return eligible[index % eligible.length] ?? settings.mode;
  });
}

/** Safely parse and normalize untrusted recall settings into a valid RecallSettings object. */
export function parseRecallSettings(value: unknown): RecallSettings {
  if (!value || typeof value !== 'object') return { ...DEFAULT_RECALL_SETTINGS };
  const settings = value as Record<string, unknown>;
  const primaryMode = ALL_RECALL_MODES.includes(settings.mode as RecallMode)
    ? (settings.mode as RecallMode)
    : 'flashcard';
  const modes = Array.isArray(settings.modes)
    ? [...new Set(settings.modes.filter((mode): mode is RecallMode => ALL_RECALL_MODES.includes(mode as RecallMode)))]
    : [];
  if (!modes.length) modes.push(primaryMode);
  const rawLimit = settings.limit;
  const parsedLimit = typeof rawLimit === 'string' && /^\d+$/.test(rawLimit.trim()) ? Number(rawLimit) : rawLimit;
  const limit: RecallLimit =
    rawLimit === 'all'
      ? 'all'
      : typeof parsedLimit === 'number' &&
          Number.isInteger(parsedLimit) &&
          parsedLimit >= MIN_RECALL_LIMIT &&
          parsedLimit <= MAX_RECALL_LIMIT
        ? parsedLimit
        : 10;
  return {
    order:
      settings.order === 'priority' || settings.order === 'sequential' || settings.order === 'random'
        ? settings.order
        : 'priority',
    scope:
      settings.scope === 'dueOnly' || settings.scope === 'dueNew' || settings.scope === 'all'
        ? settings.scope
        : 'dueNew',
    mode: modes[0]!,
    modes,
    limit,
    direction: settings.direction === 'vien' ? 'vien' : 'envi',
  };
}
