import { handleDictionaryLookupRequest } from '../../../features/dictionary/server';
import { rateLimitResponse } from '../../../lib/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  return (await rateLimitResponse(request, 'dictionary', 120)) || handleDictionaryLookupRequest(request);
}
