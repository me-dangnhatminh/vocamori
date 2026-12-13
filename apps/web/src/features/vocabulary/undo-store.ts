import type { PendingUndoDeletion as Pending } from './stage-undo-deletion';

export const UNDO_DATABASE = 'lingora-undo-deletions-v1';

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(UNDO_DATABASE, 2);
    request.onupgradeneeded = () => {
      const store = request.result.objectStoreNames.contains('operations')
        ? request.transaction!.objectStore('operations')
        : request.result.createObjectStore('operations', { keyPath: 'id' });
      if (!store.indexNames.contains('identity'))
        store.createIndex('identity', ['owner', 'kind', 'itemId'], { unique: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Unable to save the deletion'));
  });
}

export async function allOperations(): Promise<Pending[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('operations', 'readonly');
    const request = tx.objectStore('operations').getAll();
    request.onsuccess = () => resolve(request.result as Pending[]);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function putOperation(item: Pending): Promise<void> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('operations', 'readwrite');
    tx.objectStore('operations').put(item);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Unable to save the deletion'));
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function changeOperation(
  id: string,
  update: (item: Pending) => Pending | null | undefined,
): Promise<Pending | null> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('operations', 'readwrite');
    const store = tx.objectStore('operations');
    let changed: Pending | null = null;
    const request = store.get(id);
    request.onsuccess = () => {
      if (!request.result) return;
      const current = request.result as Pending;
      const next = update(current);
      if (next === undefined) return;
      changed = next || current;
      if (next) store.put(next);
      else store.delete(id);
    };
    tx.oncomplete = () => {
      db.close();
      resolve(changed);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Unable to update the deletion'));
    };
    tx.onerror = () => reject(tx.error);
  });
}
