import { parseStudioCaptionTransfer, type StudioCaptionTransfer } from '@vocamori/shared';

export type StudioCaptionSnapshot = { data: StudioCaptionTransfer; expiresAt: number };

export function parseStudioCaptionSnapshot(value: unknown, now = Date.now()): StudioCaptionSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const data = parseStudioCaptionTransfer(input.transfer);
  if (!data || typeof input.expiresAt !== 'number' || !Number.isSafeInteger(input.expiresAt) || input.expiresAt <= now)
    return null;
  return { data, expiresAt: input.expiresAt };
}

export async function requestStudioBridge(
  type: 'read-studio-caption-transfer' | 'ack-studio-caption-transfer',
  id: string,
  userId: string,
): Promise<StudioCaptionSnapshot | null> {
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    const send = () =>
      window.postMessage(
        { channel: 'lingora.studio.v1', direction: 'web', requestId, type, payload: { id, userId } },
        window.location.origin,
      );
    const receive = (event: MessageEvent) => {
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        event.data?.channel !== 'lingora.studio.v1' ||
        event.data?.direction !== 'extension' ||
        event.data?.requestId !== requestId
      )
        return;
      cleanup();
      resolve(parseStudioCaptionSnapshot(event.data?.result));
    };
    const cleanup = () => {
      window.removeEventListener('message', receive);
      window.clearTimeout(timeout);
      window.clearInterval(retry);
    };
    window.addEventListener('message', receive);
    const timeout = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, 2000);
    const retry = window.setInterval(send, 200);
    send();
  });
}
