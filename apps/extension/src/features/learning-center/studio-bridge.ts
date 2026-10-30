import { isRecord, parseStudioCaptionTransfer, type DataRecord, type Session, type StudioCaptionTransfer } from "@lingora/shared";
import { API_BASE_URL } from "../../shared/api";
import { readLocal, STORAGE_KEYS, withSyncQueueMutation, writeLocal } from "../../shared/storage";

type Sender = { id?: string; frameId?: number; url?: string; tab?: { id?: number; url?: string } };
type Transfer = { id: string; ownerId: string | null; tabId: number; expiresAt: number; data: StudioCaptionTransfer };
const TTL = 15 * 60 * 1000;

function trustedStudio(sender: Sender): boolean {
  try {
    return sender.id === chrome.runtime.id && sender.frameId === 0 && typeof sender.tab?.id === "number" &&
      new URL(sender.url || "").origin === API_BASE_URL && new URL(sender.tab.url || "").origin === API_BASE_URL;
  } catch { return false; }
}

export async function handleStudioBridge(message: DataRecord, sender: Sender): Promise<DataRecord> {
  if (message.type === "open-caption-studio") {
    let page: URL;
    try { page = new URL(sender.tab?.url || ""); } catch { throw new Error("Unsupported page"); }
    const data = parseStudioCaptionTransfer(message.transfer);
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || page.origin !== "https://www.youtube.com" ||
        page.pathname !== "/watch" || !data || page.searchParams.get("v") !== data.videoId) throw new Error("Invalid caption transfer");
    const { session } = await readLocal<{ session?: Session }>(STORAGE_KEYS.session);
    const tab = await chrome.tabs.create({ url: "about:blank", active: true });
    if (typeof tab.id !== "number") throw new Error("Unable to open Studio");
    const id = crypto.randomUUID();
    await withSyncQueueMutation(async () => {
      const current = await readLocal<{ session?: Session; studioCaptionTransfers?: Transfer[] }>([STORAGE_KEYS.session, STORAGE_KEYS.studioCaptionTransfers]);
      if ((current.session?.userId || null) !== (session?.userId || null)) throw new Error("Account changed");
      const pending = Array.isArray(current.studioCaptionTransfers) ? current.studioCaptionTransfers.filter(item => item.expiresAt > Date.now()).slice(-4) : [];
      await writeLocal({ [STORAGE_KEYS.studioCaptionTransfers]: [...pending, { id, ownerId: session?.userId || null, tabId: tab.id, expiresAt: Date.now() + TTL, data }] });
    });
    const url = `${API_BASE_URL}/learning/youtube/${data.videoId}?t=${Math.floor(data.positionMs / 1000)}#lingora-transfer=${encodeURIComponent(id)}`;
    await chrome.tabs.update(tab.id, { url });
    return { ok: true };
  }
  if (!trustedStudio(sender) || typeof message.id !== "string" || !/^[0-9a-f-]{36}$/i.test(message.id) || typeof message.userId !== "string") {
    throw new Error("Invalid caption transfer");
  }
  return withSyncQueueMutation(async () => {
    const { session, studioCaptionTransfers = [] } = await readLocal<{ session?: Session; studioCaptionTransfers?: Transfer[] }>(
      [STORAGE_KEYS.session, STORAGE_KEYS.studioCaptionTransfers]);
    if (!session || session.userId !== message.userId) throw new Error("Account changed");
    const transfers = Array.isArray(studioCaptionTransfers) ? studioCaptionTransfers.filter(item => item.expiresAt > Date.now()) : [];
    const item = transfers.find(entry => entry.id === message.id && entry.tabId === sender.tab?.id);
    if (!item || (item.ownerId && item.ownerId !== session.userId) || !parseStudioCaptionTransfer(item.data)) throw new Error("Caption transfer unavailable");
    if (message.type === "ack-studio-caption-transfer") {
      await writeLocal({ [STORAGE_KEYS.studioCaptionTransfers]: transfers.filter(entry => entry.id !== item.id) });
      return { ok: true };
    }
    if (message.type !== "read-studio-caption-transfer") throw new Error("Invalid caption transfer");
    if (!item.ownerId) {
      item.ownerId = session.userId;
      await writeLocal({ [STORAGE_KEYS.studioCaptionTransfers]: transfers });
    }
    return { transfer: item.data, expiresAt: item.expiresAt };
  });
}
