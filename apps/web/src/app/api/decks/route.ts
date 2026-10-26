import { handleCreateDeckRequest, handleListDecksRequest } from "../../../features/learning-center/decks-server";

export const runtime = "nodejs";
export async function GET(request: Request) { return handleListDecksRequest(request); }
export async function POST(request: Request) { return handleCreateDeckRequest(request); }
