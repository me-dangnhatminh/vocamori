import type { Session } from '../types/index.ts';

export function sessionNeedsRefresh(session: Session, nowSeconds = Date.now() / 1000): boolean {
  return (
    typeof session.expiresAt !== 'number' || !Number.isFinite(session.expiresAt) || session.expiresAt <= nowSeconds + 60
  );
}

export function shouldClearStoredSession(status: number): boolean {
  return status === 400 || status === 401;
}
