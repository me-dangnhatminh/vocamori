import {
  handleBatchMoveWordsRequest,
  handleDeleteWordByNameRequest,
  handleListWordsRequest,
  handleSaveWordsRequest,
} from '../../../features/vocabulary/server';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  return handleListWordsRequest(request);
}

export async function POST(request: Request) {
  return handleSaveWordsRequest(request);
}

export async function PATCH(request: Request) {
  return handleBatchMoveWordsRequest(request);
}

export async function DELETE(request: Request) {
  return handleDeleteWordByNameRequest(request);
}
