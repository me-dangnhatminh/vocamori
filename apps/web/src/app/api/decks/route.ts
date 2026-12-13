import {
  handleCreateDeckRequest,
  handleDeleteDeckRequest,
  handleListDecksRequest,
  handleRenameDeckRequest,
} from '../../../features/vocabulary/decks-server';

export const runtime = 'nodejs';
export async function GET(request: Request) {
  return handleListDecksRequest(request);
}
export async function POST(request: Request) {
  return handleCreateDeckRequest(request);
}
export async function PATCH(request: Request) {
  return handleRenameDeckRequest(request);
}
export async function DELETE(request: Request) {
  return handleDeleteDeckRequest(request);
}
