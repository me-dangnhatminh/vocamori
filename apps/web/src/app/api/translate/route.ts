import { handleTranslationRequest } from '../../../features/translation/server';
import { rateLimitResponse } from '../../../lib/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  return (await rateLimitResponse(request, 'translate', 120)) || handleTranslationRequest(request);
}
