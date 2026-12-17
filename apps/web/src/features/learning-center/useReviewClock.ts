import type { WordReviewStats } from '@vocamori/shared';
import { useEffect, useState } from 'react';

/** Refresh visible review counts at the next deadline, including after a background tab wakes. */
export function useReviewClock(items: readonly { srs?: WordReviewStats }[]): number {
  const [now, setNow] = useState(Date.now);
  const nextReviewAt = items.reduce((earliest, { srs }) => {
    if (!srs || srs.stage === 'new' || srs.dueAt === undefined || !(srs.dueAt > now)) return earliest;
    return Math.min(earliest, srs.dueAt);
  }, Infinity);

  useEffect(() => {
    const refreshClock = () => setNow(Date.now());
    const timeout = Number.isFinite(nextReviewAt)
      ? window.setTimeout(refreshClock, Math.min(2_147_483_647, Math.max(1, nextReviewAt - Date.now())))
      : undefined;
    window.addEventListener('focus', refreshClock);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('focus', refreshClock);
    };
  }, [now, nextReviewAt]);
  return now;
}
