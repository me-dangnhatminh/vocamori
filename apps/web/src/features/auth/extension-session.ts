import { sessionIdFromAccessToken, type Session } from '@vocamori/shared';

const CHANNEL = 'lingora.auth.v1';

export interface ExtensionBridgeResult {
  userId?: string | null;
  email?: string | null;
  signedOutUserIds?: string[];
  localWordCount?: number;
  session?: Session;
  conflict?: boolean;
  ok?: boolean;
  stale?: boolean;
  error?: string;
}

export function requestExtensionSession(
  type: string,
  payload: Record<string, unknown> = {},
): Promise<ExtensionBridgeResult | null> {
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    const cleanup = () => {
      window.removeEventListener('message', receive);
      clearTimeout(timeout);
      if (retry) clearInterval(retry);
    };
    const receive = (event: MessageEvent) => {
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        event.data?.channel !== CHANNEL ||
        event.data?.direction !== 'extension' ||
        event.data?.requestId !== requestId
      )
        return;
      cleanup();
      resolve(event.data.result && typeof event.data.result === 'object' ? event.data.result : null);
    };
    const send = () =>
      window.postMessage({ channel: CHANNEL, direction: 'web', requestId, type, payload }, window.location.origin);
    window.addEventListener('message', receive);
    const timeout = setTimeout(
      () => {
        cleanup();
        resolve(null);
      },
      type === 'bridge-status' ? 900 : 15000,
    );
    const retry = type === 'bridge-status' ? setInterval(send, 150) : null;
    send();
  });
}

export function isExtensionSignOut(event: MessageEvent, userId: string, accessToken?: string): boolean {
  if (
    event.source !== window ||
    event.origin !== window.location.origin ||
    event.data?.channel !== CHANNEL ||
    event.data?.direction !== 'extension' ||
    event.data?.event !== 'signed-out' ||
    event.data?.userId !== userId
  )
    return false;
  return typeof event.data.sessionId !== 'string' || sessionIdFromAccessToken(accessToken) === event.data.sessionId;
}
