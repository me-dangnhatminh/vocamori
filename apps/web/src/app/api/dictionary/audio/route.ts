import { handleDictionaryAudioRequest } from "../../../../features/dictionary/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return handleDictionaryAudioRequest(request);
}
