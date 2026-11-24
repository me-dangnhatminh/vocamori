import {
  handleDeleteSentenceRequest,
  handleReviewSentenceRequest,
} from "../../../../features/learning-center/sentences-server";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handleReviewSentenceRequest(request, context.params);
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return handleDeleteSentenceRequest(request, context.params);
}
