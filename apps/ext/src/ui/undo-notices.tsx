import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { UndoAlert, UndoNotice } from '@vocamori/learning-ui/vocabulary';
import { canUndo, isRecord, type UndoOperation } from '@vocamori/shared';
import { requestRuntimeMessage } from '../platform/messaging';
import { onStorageChanged } from '../platform/storage';

type StagedWord = UndoOperation & { word: string };
type Notice = { id: string; message: string };
type Translate = (text: string) => string;

export function isStagedWord(value: unknown): value is StagedWord {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.word === 'string' &&
    typeof value.deadline === 'number' &&
    Number.isFinite(value.deadline)
  );
}

function isNotice(value: unknown): value is Notice {
  return isRecord(value) && typeof value.id === 'string' && typeof value.message === 'string';
}

function StagedWordNotice({
  operation,
  now,
  translate,
  cancel,
}: {
  operation: StagedWord;
  now: number;
  translate: Translate;
  cancel: (id: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <UndoNotice
      operation={operation}
      label={operation.word}
      now={now}
      translate={translate}
      busy={busy}
      error={error}
      onUndo={() => {
        setBusy(true);
        void cancel(operation.id).catch((failure) => {
          setError(failure instanceof Error ? failure.message : 'Unable to undo.');
          setBusy(false);
        });
      }}
    />
  );
}

function DeletionAlert({
  notice,
  translate,
  dismiss,
}: {
  notice: Notice;
  translate: Translate;
  dismiss: (id: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <UndoAlert
      text={notice.message}
      translate={translate}
      busy={busy}
      onDismiss={() => {
        setBusy(true);
        void dismiss(notice.id).catch(() => setBusy(false));
      }}
    />
  );
}

function UndoNotices({
  operations,
  notices,
  translate,
  cancel,
  dismiss,
}: {
  operations: StagedWord[];
  notices: Notice[];
  translate: Translate;
  cancel: (id: string) => Promise<void>;
  dismiss: (id: string) => Promise<void>;
}) {
  const [now, setNow] = useState(Date.now);
  const time = Math.max(now, Date.now());
  const visible = operations.filter((item) => canUndo(item, time));
  useEffect(() => {
    if (!visible.length) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [visible.length]);

  return (
    <>
      {visible.map((operation) => (
        <StagedWordNotice key={operation.id} operation={operation} now={time} translate={translate} cancel={cancel} />
      ))}
      {notices.map((notice) => (
        <DeletionAlert key={notice.id} notice={notice} translate={translate} dismiss={dismiss} />
      ))}
    </>
  );
}

/** Own one surface's React subtree, subscription and countdown across staged operations. */
export function mountUndoNotices(target: HTMLElement | ShadowRoot, translate: Translate, onChange: () => void) {
  const container = document.createElement('div');
  container.className = 'vocamori-undo-notices';
  container.setAttribute('aria-live', 'polite');
  target.append(container);
  const root = createRoot(container);
  let operations: StagedWord[] = [];
  let notices: Notice[] = [];
  let request = 0;
  let account = 0;
  let disposed = false;

  const render = () => {
    if (!disposed)
      root.render(
        <UndoNotices
          operations={operations}
          notices={notices}
          translate={translate}
          cancel={cancel}
          dismiss={dismiss}
        />,
      );
  };
  const load = () => {
    const version = ++request;
    void requestRuntimeMessage({ type: 'list-pending-undo' })
      .then((result) => {
        if (disposed || version !== request) return;
        operations = Array.isArray(result.items) ? result.items.filter(isStagedWord) : [];
        notices = Array.isArray(result.notices) ? result.notices.filter(isNotice) : [];
        render();
      })
      .catch(() => {});
  };
  async function cancel(id: string) {
    const owner = account;
    await requestRuntimeMessage({ type: 'cancel-word-deletion', operationId: id });
    if (disposed || owner !== account) return;
    request++;
    operations = operations.filter((item) => item.id !== id);
    render();
    load();
    onChange();
  }
  async function dismiss(id: string) {
    const owner = account;
    await requestRuntimeMessage({ type: 'dismiss-undo-notice', id });
    if (disposed || owner !== account) return;
    request++;
    notices = notices.filter((item) => item.id !== id);
    render();
    load();
  }

  const unsubscribe = onStorageChanged((changes, area) => {
    if (area !== 'local') return;
    if (
      changes.session &&
      (!isRecord(changes.session.oldValue) ||
        !isRecord(changes.session.newValue) ||
        changes.session.oldValue.userId !== changes.session.newValue.userId)
    ) {
      account++;
      operations = [];
      notices = [];
      render();
    } else if (!changes.pendingUndoDeletions && !changes.undoDeletionNotices) return;
    load();
    onChange();
  });
  load();

  return {
    refresh: load,
    refreshLabels: render,
    dispose() {
      disposed = true;
      unsubscribe();
      // A surface's React cleanup can call this while its own tree is unmounting.
      queueMicrotask(() => {
        root.unmount();
        container.remove();
      });
    },
  };
}
