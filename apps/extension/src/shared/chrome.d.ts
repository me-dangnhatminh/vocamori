type ChromeStorageQuery = string | string[] | Record<string, unknown>;

interface ChromeStorageArea {
  get(keys?: ChromeStorageQuery): Promise<Record<string, unknown>>;
  get(keys: ChromeStorageQuery, callback: (items: Record<string, unknown>) => void): void;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
  setAccessLevel?(options: { accessLevel: "TRUSTED_CONTEXTS" | "TRUSTED_AND_UNTRUSTED_CONTEXTS" }): Promise<void>;
}

interface ChromeTab {
  id?: number;
  url?: string;
}

interface ChromeMessageSender {
  url?: string;
  tab?: ChromeTab;
}

declare const chrome: {
  storage: {
    local: ChromeStorageArea;
    sync: ChromeStorageArea;
    onChanged: {
      addListener(listener: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void): void;
    };
  };
  runtime: {
    getURL(path: string): string;
    lastError?: { message?: string };
    onMessage: {
      addListener(listener: (message: unknown, sender: ChromeMessageSender, sendResponse: (response: unknown) => void) => boolean | void): void;
    };
    sendMessage(message: unknown, callback?: (response: unknown) => void): void;
  };
  tabs: {
    query(queryInfo: Record<string, unknown>): Promise<ChromeTab[]>;
    query(queryInfo: Record<string, unknown>, callback: (tabs: ChromeTab[]) => void): void;
    sendMessage(tabId: number, message: unknown, callback?: (response: unknown) => void): void;
    create(createProperties: { url: string }): Promise<ChromeTab>;
    onActivated: { addListener(listener: (info: { tabId: number }) => void): void };
    onUpdated: { addListener(listener: (tabId: number, changeInfo: { status?: string }) => void): void };
  };
  sidePanel: {
    open(options: { tabId: number }): Promise<void>;
  };
};

declare function lucideIcon(name: string, label?: string): string;
declare function renderLucideIcons(root?: Document): void;
