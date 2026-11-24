import {
  handleDeleteTranscriptRequest,
  handleListTranscriptsRequest,
  handleSaveTranscriptRequest,
} from "../../../features/learning-center/transcripts-server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return handleListTranscriptsRequest(request);
}

export async function POST(request: Request) {
  return handleSaveTranscriptRequest(request);
}

export async function DELETE(request: Request) {
  return handleDeleteTranscriptRequest(request);
}
