import { handleReviewRequest } from "../../../features/learning-center/reviews-server";

export const runtime = "nodejs";
export async function POST(request: Request) { return handleReviewRequest(request); }
