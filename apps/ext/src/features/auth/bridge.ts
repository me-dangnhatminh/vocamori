import { API_BASE_URL } from '../../platform/api';
import { onRuntimeMessage, sendRuntimeMessageWithCallback } from '../../platform/messaging';
import { isRecord } from '@vocamori/shared';

const CHANNEL = 'lingora.auth.v1';
const REQUESTS = new Set([
  'bridge-status',
  'bridge-get-session',
  'bridge-adopt-session',
  'bridge-sign-out',
  'bridge-resolve-local-words',
  'bridge-sync-preferences',
]);
const STUDIO_REQUESTS = new Set(['read-studio-caption-transfer', 'ack-studio-caption-transfer']);

export function startAuthBridge(onDispose?: (cleanup: () => void) => void) {
  if (window.top !== window || location.origin !== API_BASE_URL) return;
  let disposed = false;
  const onWebMessage = (event: MessageEvent) => {
    if (event.source !== window || event.origin !== API_BASE_URL || !isRecord(event.data)) return;
    const request = event.data;
    if (
      (request.channel !== CHANNEL && request.channel !== 'lingora.studio.v1') ||
      request.direction !== 'web' ||
      typeof request.requestId !== 'string' ||
      request.requestId.length > 100 ||
      !(request.channel === CHANNEL ? REQUESTS : STUDIO_REQUESTS).has(String(request.type))
    )
      return;
    sendRuntimeMessageWithCallback(
      { ...(isRecord(request.payload) ? request.payload : {}), type: request.type },
      (response, transportError) => {
        if (disposed) return;
        window.postMessage(
          {
            channel: request.channel,
            direction: 'extension',
            requestId: request.requestId,
            result: transportError ? { error: 'Extension unavailable' } : response,
          },
          API_BASE_URL,
        );
      },
    );
  };
  window.addEventListener('message', onWebMessage);
  const unsubscribe = onRuntimeMessage((message) => {
    if (
      !isRecord(message) ||
      message.type !== 'bridge-auth-changed' ||
      message.action !== 'signed-out' ||
      typeof message.userId !== 'string'
    )
      return;
    window.postMessage(
      {
        channel: CHANNEL,
        direction: 'extension',
        event: 'signed-out',
        userId: message.userId,
        ...(typeof message.sessionId === 'string' ? { sessionId: message.sessionId } : {}),
      },
      API_BASE_URL,
    );
  });
  onDispose?.(() => {
    disposed = true;
    window.removeEventListener('message', onWebMessage);
    unsubscribe();
  });
}
