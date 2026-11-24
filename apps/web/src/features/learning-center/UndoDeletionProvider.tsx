"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createUuidV4, vocabularyIdentity, type SavedWord } from "@lingora/shared";
import { translateFixedUi } from "@lingora/shared/i18n";
import { useLearningCenter } from "./LearningCenterContext";
import { handleUndoBroadcast } from "./undo-broadcast";
import { stageUndoDeletion, type PendingUndoDeletion, type UndoDeletionKind } from "./stage-undo-deletion";

type Kind = UndoDeletionKind;
type WordIdentity = Pick<SavedWord, "word" | "sourceLanguage" | "targetLanguage" | "lemma" | "partOfSpeech">;
type Pending = PendingUndoDeletion;
type ContextValue = { stage: (kind: Kind, itemId: string, label: string, targetLanguage?: string, wordIdentity?: string, revision?: string, expectedOwnerId?: string | null) => Promise<void>; prepareWordSave: (word: WordIdentity) => Promise<void>; isPending: (kind: Kind, itemId: string | undefined) => boolean };
const Context = createContext<ContextValue | null>(null);
const DB = "lingora-undo-deletions-v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function samePendingList(a: Pending[], b: Pending[]): boolean {
  return a.length === b.length && a.every((item, i) => {
    const other = b[i];
    return other && item.id === other.id && item.deadline === other.deadline && item.lease === other.lease && item.leaseUntil === other.leaseUntil && item.retryAt === other.retryAt;
  });
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 2);
    request.onupgradeneeded = () => {
      const store = request.result.objectStoreNames.contains("operations") ? request.transaction!.objectStore("operations") : request.result.createObjectStore("operations", { keyPath: "id" });
      if (!store.indexNames.contains("identity")) store.createIndex("identity", ["owner", "kind", "itemId"], { unique: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Unable to save the deletion"));
  });
}

async function allOperations(): Promise<Pending[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("operations", "readonly");
    const request = tx.objectStore("operations").getAll();
    request.onsuccess = () => resolve(request.result as Pending[]);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

async function putOperation(item: Pending): Promise<void> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("operations", "readwrite");
    tx.objectStore("operations").put(item);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error("Unable to save the deletion")); };
    tx.onerror = () => reject(tx.error);
  });
}

async function changeOperation(id: string, update: (item: Pending) => Pending | null | undefined): Promise<Pending | null> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("operations", "readwrite");
    const store = tx.objectStore("operations");
    let changed: Pending | null = null;
    const request = store.get(id);
    request.onsuccess = () => {
      if (!request.result) return;
      const current = request.result as Pending;
      const next = update(current);
      if (next === undefined) return;
      changed = next || current;
      if (next) store.put(next); else store.delete(id);
    };
    tx.oncomplete = () => { db.close(); resolve(changed); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error("Unable to update the deletion")); };
    tx.onerror = () => reject(tx.error);
  });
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
      const filtered = items.filter(item => item.owner === owner);
      setPending(previous => samePendingList(previous, filtered) ? previous : filtered);
    }
  }, []);
  const announce = useCallback(() => { channel.current?.postMessage("changed"); }, []);
  const stage = useCallback(async (kind: Kind, itemId: string, label: string, targetLanguage?: string, wordIdentity?: string, revision?: string, expectedOwnerId?: string | null) => {
    const owner = ownerRef.current;
    if (expectedOwnerId !== undefined && expectedOwnerId !== owner) throw new Error("Account changed");
    if (!owner || !itemId) throw new Error("Sign in to delete this item.");
    if (kind === "words" && (!revision || !UUID.test(revision))) throw new Error("Reconnect and refresh this word before deleting it.");
    await stageUndoDeletion({ id: createUuidV4(), owner, kind, itemId, label: label.slice(0, 120), ...(targetLanguage ? { targetLanguage } : {}), ...(wordIdentity ? { wordIdentity } : {}), ...(revision ? { revision } : {}), deadline: Date.now() + 5000 }, () => ownerRef.current, {
      list: allOperations, put: putOperation,
      remove: async (id, expectedOwner) => { await changeOperation(id, item => item.owner === expectedOwner ? null : undefined); },
    });
    setNow(Date.now());
    await refresh(); announce();
  }, [refresh, announce]);
  const prepareWordSave = useCallback(async (word: WordIdentity) => {
    const owner = ownerRef.current;
    const normalized = word.word.trim().normalize("NFC").toLocaleLowerCase();
    const matching = (await allOperations()).filter(item => item.owner === owner && item.kind === "words" &&
      (item.wordIdentity ? item.wordIdentity === vocabularyIdentity(word) :
        item.label.trim().normalize("NFC").toLocaleLowerCase() === normalized && (!item.targetLanguage || item.targetLanguage === word.targetLanguage)));
    for (const item of matching) {
      if (!item.wordIdentity) throw new Error("Finish the pending deletion before saving this word.");
      const removed = await changeOperation(item.id, current => current.owner === owner && current.deadline > Date.now() && !current.lease ? null : undefined);
      if (!removed) throw new Error("Finish the pending deletion before saving this word.");
    }
    if (ownerRef.current !== owner) throw new Error("Account changed");
    if (matching.length) { await refresh(); announce(); }
  }, [refresh, announce]);
  const undo = useCallback(async (id: string) => {
    const owner = ownerRef.current;
    const removed = await changeOperation(id, item => item.owner === owner && item.deadline > Date.now() && !item.lease ? null : undefined);
    if (!removed && owner) setNotice({ owner, text: "The Undo period has ended." });
    await refresh(); announce();
  }, [refresh, announce]);

  useEffect(() => {
    let alive = true;
    setPending([]);
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel(DB);
      channel.current.onmessage = event => handleUndoBroadcast(event.data, ownerRef.current, {
        onNotice: text => { const owner = ownerRef.current; if (owner) setNotice({ owner, text }); },
        onDeletion: detail => window.dispatchEvent(new CustomEvent(`lingora-deletion-${detail.type}`, { detail })),
        onChanged: () => { void refresh().catch(() => {}); },
      });
    }
    const tick = async () => {
      if (running.current || !ownerRef.current) return;
      running.current = true;
      try {
        const owner = ownerRef.current;
        const items = (await allOperations()).filter(item => item.owner === owner);
        if (alive && ownerRef.current === owner) setPending(previous => samePendingList(previous, items) ? previous : items);
        if (!items.length) return;
        if (alive) setNow(Date.now());
        let mutated = false;
        for (const item of items) {
          const time = Date.now();
          if (item.deadline > time || (item.retryAt || 0) > time || (item.leaseUntil || 0) > time || ownerRef.current !== owner) continue;
          const lease = createUuidV4();
          const claimed = await changeOperation(item.id, current => current.owner === owner && current.deadline <= Date.now() &&
            (current.leaseUntil || 0) <= Date.now() ? { ...current, lease, leaseUntil: Date.now() + 30000 } : undefined);
          if (!claimed) continue;
          mutated = true;
          try {
            const token = await getAccessToken();
            if (!token || ownerRef.current !== owner) throw new Error("Sign in to finish deleting this item.");
            if (item.kind === "words" && (!item.revision || !UUID.test(item.revision))) {
              await changeOperation(item.id, current => current.lease === lease ? null : undefined);
              if (alive) setNotice({ owner, text: "This word could not be verified. It has been restored; refresh and try again." });
              const detail = { type: "superseded", owner, kind: item.kind, id: item.itemId, reason: "unverified" };
              if (ownerRef.current === owner) window.dispatchEvent(new CustomEvent("lingora-deletion-superseded", { detail }));
              channel.current?.postMessage(detail);
              continue;
            }
            const revision = item.kind === "words" ? `?revision=${encodeURIComponent(item.revision!)}` : "";
            const response = await fetch(`/api/${item.kind}/${encodeURIComponent(item.itemId)}${revision}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
            if (!response.ok && response.status !== 404) {
              if (response.status === 401) throw new Error("Sign in to finish deleting this item.");
              if (response.status === 409) {
                await changeOperation(item.id, current => current.lease === lease ? null : undefined);
                if (alive) setNotice({ owner, text: "This word changed after deletion was requested. It has been restored." });
                const detail = { type: "superseded", owner, kind: item.kind, id: item.itemId, reason: "changed" };
                if (ownerRef.current === owner) window.dispatchEvent(new CustomEvent("lingora-deletion-superseded", { detail }));
                channel.current?.postMessage(detail);
                continue;
              }
              if (response.status === 400 || response.status === 403) {
                await changeOperation(item.id, current => current.lease === lease ? null : undefined);
                if (alive) setNotice({ owner, text: "Unable to delete this item. It has been restored." });
                continue;
              }
              throw new Error("Delete pending");
            }
            await changeOperation(item.id, current => current.lease === lease ? null : undefined);
            const detail = { type: "committed", owner, kind: item.kind, id: item.itemId };
            if (ownerRef.current === owner) window.dispatchEvent(new CustomEvent("lingora-deletion-committed", { detail }));
            channel.current?.postMessage(detail);
          } catch (failure) {
            if (alive && failure instanceof Error && failure.message === "Sign in to finish deleting this item.") setNotice({ owner, text: failure.message });
            await changeOperation(item.id, current => current.lease === lease ? { ...current, lease: undefined, leaseUntil: undefined, retryAt: Date.now() + 5000 } : undefined);
          }
        }
        if (alive && mutated) { await refresh(); announce(); }
      } catch { if (alive && ownerRef.current) setNotice({ owner: ownerRef.current, text: "Unable to access pending deletions." }); }
      finally { running.current = false; }
    };
    tickRef.current = () => { void tick(); };
    const resume = () => { void tick(); };
    window.addEventListener("focus", resume); window.addEventListener("online", resume);
    void refresh().catch(() => {});
    void tick();
    return () => { alive = false; tickRef.current = () => {}; window.removeEventListener("focus", resume); window.removeEventListener("online", resume); channel.current?.close(); channel.current = null; };
  }, [getAccessToken, refresh, announce, user?.id]);

  useEffect(() => {
    if (!pending.length) return;
    const timer = window.setInterval(() => tickRef.current(), 1000);
    return () => window.clearInterval(timer);
  }, [pending.length]);

  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const visiblePending = useMemo(() => user?.id ? pending.filter(item => item.owner === user.id) : [], [pending, user?.id]);
  const isPending = useCallback((kind: Kind, itemId: string | undefined) => Boolean(itemId && visiblePending.some(item => item.kind === kind && item.itemId === itemId)), [visiblePending]);
  const contextValue = useMemo(() => ({ stage, prepareWordSave, isPending }), [stage, prepareWordSave, isPending]);
  const visibleNotice = user?.id && notice?.owner === user.id ? notice.text : "";
  return <Context.Provider value={contextValue}>
    {children}
    {(visiblePending.length > 0 || visibleNotice) && <div className="lingora-undo-notices" aria-live="polite">
      {visiblePending.length > 2 && <button type="button" className="lingora-undo-btn" onClick={() => { void Promise.all(visiblePending.filter(item => item.deadline > now).map(item => undo(item.id))); }}>{ui("Undo all")} ({visiblePending.filter(item => item.deadline > now).length})</button>}
      {visiblePending.map(item => <div key={item.id} role="status" className="lingora-undo-toast">
        {ui("Deleted")} “{item.label}” {item.deadline > now ? <button type="button" className="lingora-undo-btn" onClick={() => void undo(item.id)}>{ui("Undo")} ({Math.min(5, Math.ceil((item.deadline - now) / 1000))}s)</button> : <span>{ui("Waiting to sync deletion")}</span>}
      </div>)}
      {visibleNotice && <div role="alert" className="lingora-undo-alert">{ui(visibleNotice)} <button type="button" className="lingora-undo-btn" onClick={() => setNotice(null)}>{ui("Dismiss")}</button></div>}
    </div>}
  </Context.Provider>;
}

export function useUndoDeletion(): ContextValue {
  const context = useContext(Context);
  if (!context) throw new Error("UndoDeletionProvider is missing");
  return context;
}
