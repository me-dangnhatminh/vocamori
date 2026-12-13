const MAX_BATCH_SIZE = 500;

/** Move each group once, retaining successful IDs if a later request fails. */
export async function moveWordBatches(
  ids: string[],
  deck: string,
  token: string,
  isCurrent: () => boolean,
  request: typeof fetch = fetch,
): Promise<{ moved: string[]; error?: string }> {
  const moved: string[] = [];
  for (let offset = 0; offset < ids.length; offset += MAX_BATCH_SIZE) {
    if (!isCurrent()) return { moved, error: 'Account changed' };
    const batch = ids.slice(offset, offset + MAX_BATCH_SIZE);
    try {
      const response = await request('/api/words', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ids: batch, deck }),
      });
      const result = (await response.json()) as { ids?: string[]; error?: string };
      if (!response.ok || !Array.isArray(result.ids))
        return { moved, error: result.error || 'Unable to move selected words.' };
      const requested = new Set(batch);
      for (const id of result.ids) if (requested.delete(id)) moved.push(id);
    } catch (error) {
      return { moved, error: error instanceof Error ? error.message : 'Unable to move selected words.' };
    }
  }
  return { moved };
}
