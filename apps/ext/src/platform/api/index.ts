import type { DataRecord } from '@lingora/shared';

declare const __LINGORA_API_ORIGIN__: string;
export const API_BASE_URL = __LINGORA_API_ORIGIN__;

export async function requestApiJson<T extends DataRecord = DataRecord>(
  path: string,
  options: RequestInit = {},
  timeoutMs = 8000,
): Promise<T> {
  const controller = typeof AbortController === 'function' && !options.signal ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
      ...(controller ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
  const result = (await response.json().catch(() => ({}))) as DataRecord;
  if (!response.ok) {
    throw Object.assign(
      new Error(typeof result.error === 'string' ? result.error : `Request failed (${response.status})`),
      { status: response.status },
    );
  }
  return result as T;
}
