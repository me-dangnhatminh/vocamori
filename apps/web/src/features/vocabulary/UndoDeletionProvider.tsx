'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  canUndo,
  createUuidV4,
  undoDeadline,
  UNDO_EXPIRED,
  UNDO_LABELS,
  UNDO_WORD_CHANGED,
  vocabularyIdentity,
  type SavedWord,
  type UndoDeletionKind,
} from '@vocamori/shared';
import { translateFixedUi } from '@vocamori/shared/i18n';
import { UndoAlert, UndoNotice } from '@vocamori/learning-ui/vocabulary';
import { useLearningCenter } from '../learning-center/LearningCenterContext';
import { allOperations, changeOperation, putOperation, UNDO_DATABASE } from './undo-store';
import { handleUndoBroadcast } from './undo-broadcast';
import { stageUndoDeletion, type PendingUndoDeletion } from './stage-undo-deletion';

type Kind = UndoDeletionKind;
type WordIdentity = Pick<SavedWord, 'word' | 'sourceLanguage' | 'targetLanguage' | 'lemma' | 'partOfSpeech'>;
type Pending = PendingUndoDeletion;
type ContextValue = {
  stage: (
    kind: Kind,
    itemId: string,
    label: string,
    targetLanguage?: string,
    wordIdentity?: string,
    revision?: string,
    expectedOwnerId?: string | null,
  ) => Promise<void>;
  prepareWordSave: (word: WordIdentity) => Promise<void>;
  isPending: (kind: Kind, itemId: string | undefined) => boolean;
};
const Context = createContext<ContextValue | null>(null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function samePendingList(a: Pending[], b: Pending[]): boolean {
  return (
    a.length === b.length &&
    a.every((item, i) => {
      const other = b[i];
      return (
        other &&
        item.id === other.id &&
        item.deadline === other.deadline &&
        item.lease === other.lease &&
        item.leaseUntil === other.leaseUntil &&
        item.retryAt === other.retryAt
      );
    })
  );
}

export function UndoDeletionProvider({ children }: { children: ReactNode }) {
  const { user, getAccessToken, uiLanguage } = useLearningCenter();
  const ownerRef = useRef(user?.id);
  ownerRef.current = user?.id;
  const [pending, setPending] = useState<Pending[]>([]);
  const [notice, setNotice] = useState<{ owner: string; text: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  const channel = useRef<BroadcastChannel | null>(null);
  const running = useRef(false);
  const tickRef = useRef<() => void>(() => {});
  const refresh = useCallback(async () => {
    const owner = ownerRef.current;
    const items = await allOperations();
    if (ownerRef.current === owner) {
      const filtered = items.filter((item) => item.owner === owner);
      setPending((previous) => (samePendingList(previous, filtered) ? previous : filtered));
    }
  }, []);
  const announce = useCallback(() => {
    channel.current?.postMessage('changed');
  }, []);
  const stage = useCallback(
    async (
      kind: Kind,
      itemId: string,
      label: string,
      targetLanguage?: string,
      wordIdentity?: string,
      revision?: string,
      expectedOwnerId?: string | null,
    ) => {
      const owner = ownerRef.current;
      if (expectedOwnerId !== undefined && expectedOwnerId !== owner) throw new Error('Account changed');
      if (!owner || !itemId) throw new Error('Sign in to delete this item.');
      if (kind === 'words' && (!revision || !UUID.test(revision)))
        throw new Error('Reconnect and refresh this word before deleting it.');
      await stageUndoDeletion(
        {
          id: createUuidV4(),
          owner,
          kind,
          itemId,
          label: label.slice(0, 120),
          ...(targetLanguage ? { targetLanguage } : {}),
          ...(wordIdentity ? { wordIdentity } : {}),
          ...(revision ? { revision } : {}),
          deadline: undoDeadline(Date.now()),
        },
        () => ownerRef.current,
        {
          list: allOperations,
          put: putOperation,
          remove: async (id, expectedOwner) => {
            await changeOperation(id, (item) => (item.owner === expectedOwner ? null : undefined));
          },
        },
      );
      setNow(Date.now());
      await refresh();
      announce();
    },
    [refresh, announce],
  );
  const prepareWordSave = useCallback(
    async (word: WordIdentity) => {
      const owner = ownerRef.current;
      const normalized = word.word.trim().normalize('NFC').toLocaleLowerCase();
      const matching = (await allOperations()).filter(
        (item) =>
          item.owner === owner &&
          item.kind === 'words' &&
          (item.wordIdentity
            ? item.wordIdentity === vocabularyIdentity(word)
            : item.label.trim().normalize('NFC').toLocaleLowerCase() === normalized &&
              (!item.targetLanguage || item.targetLanguage === word.targetLanguage)),
      );
      for (const item of matching) {
        if (!item.wordIdentity) throw new Error('Finish the pending deletion before saving this word.');
        const removed = await changeOperation(item.id, (current) =>
          current.owner === owner && canUndo(current, Date.now()) && !current.lease ? null : undefined,
        );
        if (!removed) throw new Error('Finish the pending deletion before saving this word.');
      }
      if (ownerRef.current !== owner) throw new Error('Account changed');
      if (matching.length) {
        await refresh();
        announce();
      }
    },
    [refresh, announce],
  );
  const undo = useCallback(
    async (id: string) => {
      const owner = ownerRef.current;
      try {
        const removed = await changeOperation(id, (item) =>
          item.owner === owner && canUndo(item, Date.now()) && !item.lease ? null : undefined,
        );
        if (!removed && owner) setNotice({ owner, text: UNDO_EXPIRED });
        await refresh();
        announce();
      } catch {
        if (owner) setNotice({ owner, text: 'Unable to undo.' });
      }
    },
    [refresh, announce],
  );

  useEffect(() => {
    let alive = true;
    setPending([]);
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel(UNDO_DATABASE);
      channel.current.onmessage = (event) =>
        handleUndoBroadcast(event.data, ownerRef.current, {
          onNotice: (text) => {
            const owner = ownerRef.current;
            if (owner) setNotice({ owner, text });
          },
          onDeletion: (detail) => window.dispatchEvent(new CustomEvent(`vocamori-deletion-${detail.type}`, { detail })),
          onChanged: () => {
            void refresh().catch(() => {});
          },
        });
    }
    const tick = async () => {
      if (running.current || !ownerRef.current) return;
      running.current = true;
      try {
        const owner = ownerRef.current;
        const items = (await allOperations()).filter((item) => item.owner === owner);
        if (alive && ownerRef.current === owner)
          setPending((previous) => (samePendingList(previous, items) ? previous : items));
        if (!items.length) return;
        if (alive) setNow(Date.now());
        let mutated = false;
        for (const item of items) {
          const time = Date.now();
          if (
            canUndo(item, time) ||
            (item.retryAt || 0) > time ||
            (item.leaseUntil || 0) > time ||
            ownerRef.current !== owner
          )
            continue;
          const lease = createUuidV4();
          const claimed = await changeOperation(item.id, (current) =>
            current.owner === owner &&
            !canUndo(current, Date.now()) &&
            (current.retryAt || 0) <= Date.now() &&
            (current.leaseUntil || 0) <= Date.now()
              ? { ...current, lease, leaseUntil: Date.now() + 30000 }
              : undefined,
          );
          if (!claimed) continue;
          mutated = true;
          try {
            const token = await getAccessToken();
            if (!token || ownerRef.current !== owner) throw new Error('Sign in to finish deleting this item.');
            if (item.kind === 'words' && (!item.revision || !UUID.test(item.revision))) {
              await changeOperation(item.id, (current) => (current.lease === lease ? null : undefined));
              if (alive)
                setNotice({
                  owner,
                  text: 'This word could not be verified. It has been restored; refresh and try again.',
                });
              const detail = { type: 'superseded', owner, kind: item.kind, id: item.itemId, reason: 'unverified' };
              if (ownerRef.current === owner)
                window.dispatchEvent(new CustomEvent('vocamori-deletion-superseded', { detail }));
              channel.current?.postMessage(detail);
              continue;
            }
            const revision = item.kind === 'words' ? `?revision=${encodeURIComponent(item.revision!)}` : '';
            const response = await fetch(`/api/${item.kind}/${encodeURIComponent(item.itemId)}${revision}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            });
            if (!response.ok && response.status !== 404) {
              if (response.status === 401) throw new Error('Sign in to finish deleting this item.');
              if (response.status === 409) {
                await changeOperation(item.id, (current) => (current.lease === lease ? null : undefined));
                if (alive) setNotice({ owner, text: UNDO_WORD_CHANGED });
                const detail = { type: 'superseded', owner, kind: item.kind, id: item.itemId, reason: 'changed' };
                if (ownerRef.current === owner)
                  window.dispatchEvent(new CustomEvent('vocamori-deletion-superseded', { detail }));
                channel.current?.postMessage(detail);
                continue;
              }
              if (response.status === 400 || response.status === 403) {
                await changeOperation(item.id, (current) => (current.lease === lease ? null : undefined));
                if (alive) setNotice({ owner, text: 'Unable to delete this item. It has been restored.' });
                continue;
              }
              throw new Error('Delete pending');
            }
            await changeOperation(item.id, (current) => (current.lease === lease ? null : undefined));
            const detail = { type: 'committed', owner, kind: item.kind, id: item.itemId };
            if (ownerRef.current === owner)
              window.dispatchEvent(new CustomEvent('vocamori-deletion-committed', { detail }));
            channel.current?.postMessage(detail);
          } catch (failure) {
            if (alive && failure instanceof Error && failure.message === 'Sign in to finish deleting this item.')
              setNotice({ owner, text: failure.message });
            await changeOperation(item.id, (current) =>
              current.lease === lease
                ? { ...current, lease: undefined, leaseUntil: undefined, retryAt: Date.now() + 5000 }
                : undefined,
            );
          }
        }
        if (alive && mutated) {
          await refresh();
          announce();
        }
      } catch {
        if (alive && ownerRef.current)
          setNotice({ owner: ownerRef.current, text: 'Unable to access pending deletions.' });
      } finally {
        running.current = false;
      }
    };
    tickRef.current = () => {
      void tick();
    };
    const resume = () => {
      void tick();
    };
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    void refresh().catch(() => {});
    void tick();
    return () => {
      alive = false;
      tickRef.current = () => {};
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
      channel.current?.close();
      channel.current = null;
    };
  }, [getAccessToken, refresh, announce, user?.id]);

  useEffect(() => {
    if (!pending.length) return;
    const timer = window.setInterval(() => tickRef.current(), 1000);
    return () => window.clearInterval(timer);
  }, [pending.length]);

  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const visiblePending = useMemo(
    () => (user?.id ? pending.filter((item) => item.owner === user.id) : []),
    [pending, user?.id],
  );
  const isPending = useCallback(
    (kind: Kind, itemId: string | undefined) =>
      Boolean(itemId && visiblePending.some((item) => item.kind === kind && item.itemId === itemId)),
    [visiblePending],
  );
  const contextValue = useMemo(() => ({ stage, prepareWordSave, isPending }), [stage, prepareWordSave, isPending]);
  const visibleNotice = user?.id && notice?.owner === user.id ? notice.text : '';
  const undoable = visiblePending.filter((item) => canUndo(item, now));
  return (
    <Context.Provider value={contextValue}>
      {children}
      {(visiblePending.length > 0 || visibleNotice) && (
        <div className="vocamori-undo-notices" aria-live="polite">
          {visiblePending.length > 2 && undoable.length > 0 && (
            <button
              type="button"
              className="vocamori-undo-btn"
              onClick={() => {
                void Promise.all(undoable.map((item) => undo(item.id)));
              }}
            >
              {ui(UNDO_LABELS.undoAll)} ({undoable.length})
            </button>
          )}
          {visiblePending.map((item) => (
            <UndoNotice
              key={item.id}
              operation={item}
              label={item.label}
              now={now}
              translate={ui}
              onUndo={() => {
                void undo(item.id);
              }}
            />
          ))}
          {visibleNotice && <UndoAlert text={visibleNotice} translate={ui} onDismiss={() => setNotice(null)} />}
        </div>
      )}
    </Context.Provider>
  );
}

export function useUndoDeletion(): ContextValue {
  const context = useContext(Context);
  if (!context) throw new Error('UndoDeletionProvider is missing');
  return context;
}
