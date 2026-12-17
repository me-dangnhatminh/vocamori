'use client';

import { UNDO_LABELS, undoSecondsRemaining, type UndoOperation } from '@vocamori/shared';

interface UndoNoticeProps {
  operation: UndoOperation;
  label: string;
  now: number;
  translate: (text: string) => string;
  onUndo: () => void;
  busy?: boolean;
  error?: string;
}

export function UndoNotice({ operation, label, now, translate, onUndo, busy, error }: UndoNoticeProps) {
  const remaining = undoSecondsRemaining(operation, now);
  return (
    <div role="status" className="vocamori-undo-toast">
      <span>
        {error ? (
          translate(error)
        ) : (
          <>
            {translate(UNDO_LABELS.deleted)} “{label}”
          </>
        )}
      </span>
      {remaining > 0 ? (
        <button type="button" className="vocamori-undo-btn" disabled={busy} onClick={onUndo}>
          {translate(UNDO_LABELS.undo)} ({remaining}s)
        </button>
      ) : (
        <span>{translate(UNDO_LABELS.waiting)}</span>
      )}
    </div>
  );
}

interface UndoAlertProps {
  text: string;
  translate: (text: string) => string;
  onDismiss: () => void;
  busy?: boolean;
}

export function UndoAlert({ text, translate, onDismiss, busy }: UndoAlertProps) {
  return (
    <div role="alert" className="vocamori-undo-alert">
      <span>{translate(text)}</span>
      <button type="button" className="vocamori-undo-btn" disabled={busy} onClick={onDismiss}>
        {translate(UNDO_LABELS.dismiss)}
      </button>
    </div>
  );
}
