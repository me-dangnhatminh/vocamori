import { handleDictionaryAudioRequest } from '../../../../features/dictionary/server';
import { rateLimitResponse } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  return (await rateLimitResponse(request, 'dictionary-audio', 120)) || handleDictionaryAudioRequest(request);
}
