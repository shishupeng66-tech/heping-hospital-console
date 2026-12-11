import { getActivityDashboard } from '@/features/activities/api/data';
import { errorResponse } from '@/lib/auth/access';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  try {
    return Response.json(await getActivityDashboard(request.headers), {
      headers: { 'Cache-Control': 'private, no-store' }
    });
  } catch (error) {
    return errorResponse(error);
  }
}
