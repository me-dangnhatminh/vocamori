import { handleListSentencesRequest, handleSaveSentenceRequest } from "../../../features/learning-center/sentences-server";

export const runtime = "nodejs";
export async function GET(request: Request) { return handleListSentencesRequest(request); }
export async function POST(request: Request) { return handleSaveSentenceRequest(request); }
