import { handleDeleteSentenceRequest } from "../../../../features/learning-center/sentences-server";

export const runtime = "nodejs";
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return handleDeleteSentenceRequest(request, context.params);
}
