export type UndoDeletionKind = "words" | "sentences";
export type PendingUndoDeletion = { id: string; owner: string; kind: UndoDeletionKind; itemId: string; label: string; targetLanguage?: string; wordIdentity?: string; revision?: string; deadline: number; leaseUntil?: number; lease?: string; retryAt?: number };

type Store = {
  list: () => Promise<PendingUndoDeletion[]>;
  put: (item: PendingUndoDeletion) => Promise<void>;
  remove: (id: string, owner: string) => Promise<void>;
};

/** Stage against the owner that initiated the action, even if the account changes during storage operations. */
export async function stageUndoDeletion(
  item: PendingUndoDeletion,
  currentOwner: () => string | undefined,
  store: Store,
): Promise<void> {
  if (currentOwner() !== item.owner) throw new Error("Account changed");
  const existing = (await store.list()).some(entry => entry.owner === item.owner && entry.kind === item.kind && entry.itemId === item.itemId);
  if (currentOwner() !== item.owner) throw new Error("Account changed");
  if (existing) return;
  let created = false;
  try { await store.put(item); created = true; }
  catch (error) { if (!(error instanceof DOMException) || error.name !== "ConstraintError") throw error; }
  if (currentOwner() !== item.owner) {
    if (created) await store.remove(item.id, item.owner);
    throw new Error("Account changed");
  }
}
