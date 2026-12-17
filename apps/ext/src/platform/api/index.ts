import { isRecord, type DataRecord } from '@vocamori/shared';

declare const __VOCAMORI_API_ORIGIN__: string;
export const API_BASE_URL = __VOCAMORI_API_ORIGIN__;

export async function requestApiJson<T extends DataRecord = DataRecord>(
  path: string,
  options: RequestInit = {},
  timeoutMs = 8000,
): Promise<T> {
  const controller = typeof AbortController === 'function' && !options.signal ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let response: Response;
  let result: unknown;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', ...options.headers },
      ...(controller ? { signal: controller.signal } : {}),
    });
    // A deployment protection page or broken response cannot acknowledge a write
    // or invalidate a session. The timeout covers the body as well as headers.
    result = await response.json().catch(() => null);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!isRecord(result)) throw new Error('Invalid VocaMori API response.');
  if (!response.ok) {
    throw Object.assign(
      new Error(typeof result.error === 'string' ? result.error : `Request failed (${response.status})`),
      {
        status: response.status,
        ...(response.status === 409 &&
        typeof result.deletionId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.deletionId)
          ? { deletionId: result.deletionId }
          : {}),
      },
    );
  }
  return result as T;
}
