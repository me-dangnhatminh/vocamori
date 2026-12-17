import { isRecord } from '@vocamori/shared';

export const deletedWordNotice = 'Word was deleted. Save again to start a new review schedule.';

/** Only the conflict for an actual deletion may enable a new save. */
export function readDeletionId(body: unknown): string | undefined {
  if (
    isRecord(body) &&
    typeof body.deletionId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.deletionId)
  )
    return body.deletionId;
}
