import { handleGetPreferencesRequest, handlePatchPreferencesRequest } from "../../../features/preferences/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return handleGetPreferencesRequest(request);
}

export async function PATCH(request: Request) {
  return handlePatchPreferencesRequest(request);
}
