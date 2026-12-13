import { handleLearningOverviewRequest } from '../../../../features/learning-center/overview-server';

export const runtime = 'nodejs';
export async function GET(request: Request) {
  return handleLearningOverviewRequest(request);
}
