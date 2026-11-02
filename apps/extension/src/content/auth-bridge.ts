import { API_BASE_URL } from "../shared/api";
import { isRecord } from "@lingora/shared";

const CHANNEL = "lingora.auth.v1";
const REQUESTS = new Set(["bridge-status", "bridge-get-session", "bridge-adopt-session", "bridge-sign-out", "bridge-resolve-local-words", "bridge-sync-preferences"]);
const STUDIO_REQUESTS = new Set(["read-studio-caption-transfer", "ack-studio-caption-transfer"]);

export function startAuthBridge() {
  if (window.top !== window || location.origin !== API_BASE_URL) return;
  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== API_BASE_URL || !isRecord(event.data)) return;
    const request = event.data;
    if ((request.channel !== CHANNEL && request.channel !== "lingora.studio.v1") || request.direction !== "web" || typeof request.requestId !== "string" ||
        request.requestId.length > 100 || !(request.channel === CHANNEL ? REQUESTS : STUDIO_REQUESTS).has(String(request.type))) return;
    try {
      chrome.runtime.sendMessage({ ...(isRecord(request.payload) ? request.payload : {}), type: request.type }, response => {
        const error = chrome.runtime.lastError;
        window.postMessage({ channel: request.channel, direction: "extension", requestId: request.requestId,
          result: error ? { error: "Extension unavailable" } : response }, API_BASE_URL);
      });
    } catch { /* An extension update can invalidate the context. */ }
  });
  chrome.runtime.onMessage.addListener(message => {
    if (!isRecord(message) || message.type !== "bridge-auth-changed" || message.action !== "signed-out" || typeof message.userId !== "string") return;
    window.postMessage({ channel: CHANNEL, direction: "extension", event: "signed-out", userId: message.userId, ...(typeof message.sessionId === "string" ? { sessionId: message.sessionId } : {}) }, API_BASE_URL);
  });
}
