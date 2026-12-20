type ChromeStorageQuery = string | string[] | Record<string, unknown>;

interface ChromeStorageArea {
  readonly QUOTA_BYTES?: number;
  getBytesInUse?(keys: ChromeStorageQuery | null): Promise<number>;
  get(keys?: ChromeStorageQuery): Promise<Record<string, unknown>>;
  get(keys: ChromeStorageQuery, callback: (items: Record<string, unknown>) => void): void;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
  setAccessLevel?(options: { accessLevel: 'TRUSTED_CONTEXTS' | 'TRUSTED_AND_UNTRUSTED_CONTEXTS' }): Promise<void>;
}

interface ChromeTab {
  id?: number;
  url?: string;
}

interface ChromeMessageSender {
  id?: string;
  frameId?: number;
  url?: string;
  tab?: ChromeTab;
}

declare const chrome: {
  i18n?: {
    detectLanguage(text: string): Promise<{
      isReliable: boolean;
      languages: { language: string; percentage: number }[];
    }>;
  };
  storage: {
    local: ChromeStorageArea;
    sync: ChromeStorageArea;
    onChanged: {
      addListener(
        listener: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void,
      ): void;
      removeListener(
        listener: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void,
      ): void;
    };
  };
  runtime: {
    id: string;
    getURL(path: string): string;
    lastError?: { message?: string };
    onMessage: {
      addListener(
        listener: (
          message: unknown,
          sender: ChromeMessageSender,
          sendResponse: (response: unknown) => void,
        ) => boolean | void,
      ): void;
      removeListener?(
        listener: (
          message: unknown,
          sender: ChromeMessageSender,
          sendResponse: (response: unknown) => void,
        ) => boolean | void,
      ): void;
    };
    sendMessage(message: unknown, callback?: (response: unknown) => void): void;
  };
  windows: { getCurrent(): Promise<{ id: number }> };
  tabs: {
    getCurrent(): Promise<ChromeTab | undefined>;
    query(queryInfo: Record<string, unknown>): Promise<ChromeTab[]>;
    query(queryInfo: Record<string, unknown>, callback: (tabs: ChromeTab[]) => void): void;
    sendMessage(tabId: number, message: unknown): Promise<unknown>;
    sendMessage(tabId: number, message: unknown, callback: (response: unknown) => void): void;
    create(createProperties: { url: string; active?: boolean }): Promise<ChromeTab>;
    update(tabId: number, updateProperties: { url: string }): Promise<ChromeTab>;
    onActivated: {
      addListener(listener: (info: { tabId: number }) => void): void;
      removeListener(listener: (info: { tabId: number }) => void): void;
    };
    onUpdated: {
      addListener(listener: (tabId: number, changeInfo: { status?: string }) => void): void;
      removeListener(listener: (tabId: number, changeInfo: { status?: string }) => void): void;
    };
  };
  sidePanel: {
    open(options: { tabId: number } | { windowId: number }): Promise<void>;
  };
  action?: {
    openPopup?(): Promise<void>;
  };
};
