/** Persist epoch milliseconds so a reload or worker restart cannot reset the window. */
export interface UndoOperation {
  id: string;
  deadline: number;
  targetLanguage?: string;
  wordIdentity?: string;
  revision?: string;
}

export type UndoDeletionKind = 'words' | 'sentences';

/** The existing Chrome storage representation. */
export interface PendingUndoDeletion extends UndoOperation {
  /** Only for presenting the five-second action. Ownership remains account-scoped. */
  surface?: string;
  ownerId: string | null;
  word: string;
  wordId?: string;
  savedAt?: number;
  queueMutationId?: string;
  queuedSavedAt?: number;
}

export const UNDO_WINDOW_MS = 5000;
export const UNDO_EXPIRED = 'The Undo period has ended.';
export const UNDO_WORD_CHANGED = 'This word changed after deletion was requested. It has been restored.';
export const UNDO_LABELS = {
  deleted: 'Deleted',
  undo: 'Undo',
  undoAll: 'Undo all',
  waiting: 'Waiting to sync deletion',
  dismiss: 'Dismiss',
} as const;

export function undoDeadline(now: number): number {
  return now + UNDO_WINDOW_MS;
}

export function canUndo(operation: Pick<UndoOperation, 'deadline'>, now: number): boolean {
  return operation.deadline > now;
}

export function undoSecondsRemaining(operation: Pick<UndoOperation, 'deadline'>, now: number): number {
  return Math.max(0, Math.min(UNDO_WINDOW_MS / 1000, Math.ceil((operation.deadline - now) / 1000)));
}
