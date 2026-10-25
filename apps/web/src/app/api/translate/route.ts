import { handleTranslationRequest } from "../../../features/translation/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleTranslationRequest(request);
}
