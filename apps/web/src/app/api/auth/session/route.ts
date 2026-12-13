import { handleSessionRequest } from '../../../../features/auth/server';
import { rateLimitResponse } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  return (await rateLimitResponse(request, 'auth', 30)) || handleSessionRequest(request);
}
