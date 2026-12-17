import { REVIEW_GRADES, type ReviewGrade } from '@vocamori/shared';

export type ReviewAttempt = { wordId: string; grade: ReviewGrade; id: string };

const key = (owner: string) => `lingora:review:${owner}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Keep only the in-flight mutation in this tab. Never store the word or its translation.
export function rememberReview(owner: string, { wordId, grade, id }: ReviewAttempt): void {
  try {
    window.sessionStorage.setItem(key(owner), JSON.stringify({ wordId, grade, id }));
  } catch {
    // Browsers can disable storage. The current card still supports in-memory retry.
  }
}

export function interruptedReview(owner: string): ReviewAttempt | null {
  try {
    const raw = window.sessionStorage.getItem(key(owner));
    if (!raw) return null;
    const { wordId, grade, id } = JSON.parse(raw);
    if (typeof wordId !== 'string' || !UUID.test(wordId) || typeof id !== 'string' || !UUID.test(id)) return null;
    return REVIEW_GRADES.includes(grade) ? { wordId, grade, id } : null;
  } catch {
    return null;
  }
}

export function forgetReview(owner: string, id: string): void {
  try {
    // An older workspace can finish its request after the learner has moved on.
    if (interruptedReview(owner)?.id === id) window.sessionStorage.removeItem(key(owner));
  } catch {
    // If removal fails, replaying this ID is safe.
  }
}
