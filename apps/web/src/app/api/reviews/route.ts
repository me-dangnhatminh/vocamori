import { handleListReviewsRequest, handleReviewRequest } from '../../../features/learning-center/reviews-server';

export const runtime = 'nodejs';
export async function GET(request: Request) {
  return handleListReviewsRequest(request);
}
export async function POST(request: Request) {
  return handleReviewRequest(request);
}
