// Same-origin extension pages only. Never put a route in the sender URL or store user data here.
type Destination = 'library' | 'settings';
const routeKey = (windowId: number, tab: boolean) => 'vocamori:navigate:' + windowId + (tab ? ':fallback' : ':panel');

export async function openWorkspace(destination: Destination, windowId: number) {
  const key = routeKey(windowId, false);
  const intent = JSON.stringify({ destination, expires: Date.now() + 10000, nonce: crypto.randomUUID() });
  try {
    localStorage.setItem(key, intent);
    await chrome.sidePanel.open({ windowId });
  } catch {
    localStorage.removeItem(key);
    localStorage.setItem(routeKey(windowId, true), intent);
    await chrome.tabs.create({ url: chrome.runtime.getURL('vocabulary.html') });
  }
  window.close();
}

export async function listenForDestination(navigate: (destination: Destination) => void, signal: AbortSignal) {
  const [win, tab] = await Promise.all([chrome.windows.getCurrent(), chrome.tabs.getCurrent()]);
  if (signal.aborted) return;
  const key = routeKey(win.id, !!tab);
  function consume() {
    const value = localStorage.getItem(key);
    if (!value) return;
    localStorage.removeItem(key);
    try {
      const { destination, expires } = JSON.parse(value);
      if (expires >= Date.now() && (destination === 'library' || destination === 'settings')) navigate(destination);
    } catch {
      /* Ignore stale or invalid intents. */
    }
  }
  if (!tab)
    window.addEventListener(
      'storage',
      (event) => {
        if (event.key === key) consume();
      },
      { signal },
    );
  consume();
}
