import { handleSessionRequest } from "../../../../features/auth/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleSessionRequest(request);
}
