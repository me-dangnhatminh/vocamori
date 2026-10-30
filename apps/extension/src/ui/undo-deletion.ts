import { isRecord, type PendingUndoDeletion } from "@lingora/shared";
import { requestRuntimeMessage } from "../shared/messaging";

type Root = HTMLElement | ShadowRoot;
type Translate = (text: string) => string;
const observedRoots = new WeakSet<object>();
const accountVersions = new WeakMap<object, number>();

function observeAccount(root: Root, ui: Translate, refresh: () => void): void {
  if (observedRoots.has(root)) return;
  observedRoots.add(root);
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.session) {
      accountVersions.set(root, (accountVersions.get(root) || 0) + 1);
      root.querySelectorAll("[data-undo-id], [data-undo-notice-id]").forEach(node => node.remove());
      restoreUndoDeletions(root, ui, refresh);
      refresh();
    } else if (changes.pendingUndoDeletions && Array.isArray(changes.pendingUndoDeletions.newValue)) {
      const ids = new Set(changes.pendingUndoDeletions.newValue.filter(isRecord).map(item => item.id));
      root.querySelectorAll<HTMLElement>("[data-undo-id]").forEach(node => { if (!ids.has(node.dataset.undoId)) node.remove(); });
      refresh();
    }
    if (changes.undoDeletionNotices) { restoreUndoDeletions(root, ui, refresh); refresh(); }
  });
}

function showDeletionNotice(root: Root, value: unknown, ui: Translate): void {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.message !== "string") return;
  if ([...root.querySelectorAll<HTMLElement>("[data-undo-notice-id]")].some(node => node.dataset.undoNoticeId === value.id)) return;
  const notice = document.createElement("div"); notice.dataset.undoNoticeId = value.id;
  notice.setAttribute("role", "alert");
  notice.style.cssText = "position:fixed;bottom:12px;right:12px;z-index:10001;padding:10px;background:var(--color-bg-surface,#20212a);color:var(--color-text-primary,#fff);border:1px solid var(--color-border-default,currentColor);border-radius:8px;font:13px sans-serif;pointer-events:auto";
  const message = document.createElement("span"); message.textContent = ui(value.message);
  const dismiss = document.createElement("button"); dismiss.type = "button"; dismiss.textContent = ui("Dismiss");
  dismiss.addEventListener("click", () => { dismiss.disabled = true; void requestRuntimeMessage({ type: "dismiss-undo-notice", id: value.id })
    .then(() => notice.remove()).catch(() => { dismiss.disabled = false; }); });
  notice.append(message, dismiss); root.append(notice);
}

export function showUndoDeletion(root: Root, value: unknown, ui: Translate, refresh: () => void): void {
  observeAccount(root, ui, refresh);
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.word !== "string" || typeof value.deadline !== "number" || value.deadline <= Date.now()) return;
  const operation = value as unknown as PendingUndoDeletion;
  if (root.querySelector(`[data-undo-id="${operation.id}"]`)) return;
  const notice = document.createElement("div");
  notice.dataset.undoId = operation.id;
  notice.setAttribute("role", "status");
  const offset = 12 + root.querySelectorAll("[data-undo-id]").length * 52;
  notice.style.cssText = `position:fixed;bottom:${offset}px;right:12px;z-index:10000;padding:10px;background:var(--color-bg-surface,#20212a);color:var(--color-text-primary,#fff);border:1px solid var(--color-border-default,currentColor);border-radius:8px;font:13px sans-serif;pointer-events:auto`;
  const label = document.createElement("span");
  label.textContent = `${ui("Deleted")} “${operation.word}” `;
  const button = document.createElement("button"); button.type = "button";
  notice.append(label, button); root.append(notice);
  const render = () => {
    const remaining = Math.ceil((operation.deadline - Date.now()) / 1000);
    if (remaining <= 0) { clearInterval(timer); notice.remove(); return; }
    button.textContent = `${ui("Undo")} (${remaining}s)`;
  };
  const timer = setInterval(render, 250);
  render();
  button.addEventListener("click", () => {
    button.disabled = true;
    void requestRuntimeMessage({ type: "cancel-word-deletion", operationId: operation.id }).then(() => {
      clearInterval(timer); notice.remove(); refresh();
    }).catch(error => { label.textContent = ui(error instanceof Error ? error.message : "Unable to undo."); button.disabled = false; });
  });
}

export function restoreUndoDeletions(root: Root, ui: Translate, refresh: () => void): void {
  observeAccount(root, ui, refresh);
  const version = accountVersions.get(root) || 0;
  void requestRuntimeMessage({ type: "list-pending-undo" }).then(result => {
    if ((accountVersions.get(root) || 0) !== version) return;
    if (Array.isArray(result.items)) for (const item of result.items) showUndoDeletion(root, item, ui, refresh);
    if (Array.isArray(result.notices)) {
      const ids = new Set(result.notices.filter(isRecord).map(item => item.id));
      root.querySelectorAll<HTMLElement>("[data-undo-notice-id]").forEach(node => { if (!ids.has(node.dataset.undoNoticeId)) node.remove(); });
      for (const item of result.notices) showDeletionNotice(root, item, ui);
    }
  }).catch(() => {});
}
