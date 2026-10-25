import { handleCreateBookRequest, handleListBooksRequest } from "../../../features/learning-center/books-server";

export const runtime = "nodejs";
export async function GET(request: Request) { return handleListBooksRequest(request); }
export async function POST(request: Request) { return handleCreateBookRequest(request); }
