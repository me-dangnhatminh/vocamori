import { isRecord, type DataRecord } from '@vocamori/shared';

declare const __VOCAMORI_API_ORIGIN__: string;
export const API_BASE_URL = __VOCAMORI_API_ORIGIN__;

// Do not confuse a deployment challenge with an expired VocaMori session.
// Only the two public lookup paths have a direct-provider alternative.
export class DeploymentChallenge extends Error {}
let retryLookupAt = 0;

export async function requestApiJson<T extends DataRecord = DataRecord>(
  path: string,
  options: RequestInit = {},
  timeoutMs = 8000,
): Promise<T> {
  const lookup = path === '/api/translate' || path === '/api/dictionary';
  if (lookup && Date.now() < retryLookupAt) throw new DeploymentChallenge('Vercel authentication required');
  const controller = typeof AbortController === 'function' && !options.signal ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let response: Response;
  let result: unknown;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        ...(lookup ? { Accept: 'application/json' } : {}),
        ...options.headers,
      },
      ...(controller ? { signal: controller.signal } : {}),
    });
    // A deployment protection page or broken response cannot acknowledge a write
    // or invalidate a session. The timeout covers the body as well as headers.
    result = await response.json().catch(() => null);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!isRecord(result)) throw new Error('Invalid VocaMori API response.');
  if (
    response.status === 401 &&
    isRecord(result.protection) &&
    result.protection.vercel_auth_enabled === true &&
    new URL(API_BASE_URL).hostname.endsWith('.vercel.app')
  ) {
    if (lookup) retryLookupAt = Date.now() + 60_000;
    throw new DeploymentChallenge('Vercel authentication required');
  }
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
