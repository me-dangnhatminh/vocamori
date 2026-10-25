import { handleDictionaryLookupRequest } from "../../../features/dictionary/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleDictionaryLookupRequest(request);
}
