import { handleDeleteWordRequest, handleMoveWordRequest } from '../../../../features/vocabulary/server';

export const runtime = 'nodejs';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handleMoveWordRequest(request, context.params);
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return handleDeleteWordRequest(request, context.params);
}
