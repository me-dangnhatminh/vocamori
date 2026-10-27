import type { SrsRecord } from "../../shared/storage";

export function computeSm2Review(
  prev: SrsRecord | undefined,
  grade: "again" | "hard" | "good" | "easy",
  now = Date.now(),
): SrsRecord {
  const ease = prev?.easeFactor ?? 2.5;
  const reps = prev?.reps ?? 0;
  const lapses = prev?.lapses ?? 0;
  const prevInterval = prev?.intervalDays ?? 0;

  if (grade === "again") {
    return {
      stage: "learning",
      intervalDays: 0,
      easeFactor: Math.max(1.3, Number((ease - 0.2).toFixed(2))),
      reps: 0,
      lapses: lapses + 1,
      dueAt: now + 10 * 60 * 1000, // 10 minutes
      lastReviewedAt: now,
    };
  }
  if (grade === "hard") {
    const nextInterval = reps === 0 ? 1 : Math.max(1, Math.round(prevInterval * 1.2));
    return {
      stage: nextInterval >= 14 ? "mastered" : "review",
      intervalDays: nextInterval,
      easeFactor: Math.max(1.3, Number((ease - 0.15).toFixed(2))),
      reps: reps + 1,
      lapses,
      dueAt: now + nextInterval * 86400000,
      lastReviewedAt: now,
    };
  }
  if (grade === "good") {
    const nextInterval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(2, Math.round(prevInterval * ease));
    return {
      stage: nextInterval >= 14 ? "mastered" : "review",
      intervalDays: nextInterval,
      easeFactor: Number(ease.toFixed(2)),
      reps: reps + 1,
      lapses,
      dueAt: now + nextInterval * 86400000,
      lastReviewedAt: now,
    };
  }
  // easy
  const nextInterval = reps === 0 ? 4 : Math.max(4, Math.round((prevInterval || 2) * ease * 1.3));
  return {
    stage: nextInterval >= 10 ? "mastered" : "review",
    intervalDays: nextInterval,
    easeFactor: Number((ease + 0.15).toFixed(2)),
    reps: reps + 1,
    lapses,
    dueAt: now + nextInterval * 86400000,
    lastReviewedAt: now,
  };
}

