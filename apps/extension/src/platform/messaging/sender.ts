export function isExtensionPanel(url: string | undefined): boolean {
  return url === chrome.runtime.getURL("popup.html") || url === chrome.runtime.getURL("vocabulary.html");
}

export function isWebPage(url: string | undefined): boolean {
  return Boolean(url && /^https?:\/\//i.test(url));
}

export function isTopLevelOrigin(sender: ChromeMessageSender, origin: string): boolean {
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || typeof sender.tab?.id !== "number") return false;
  try {
    return new URL(sender.url || "").origin === origin && new URL(sender.tab.url || "").origin === origin;
  } catch {
    return false;
  }
}
