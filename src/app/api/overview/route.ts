import { getOverview } from '@/features/overview/api/data';
import { errorResponse } from '@/lib/auth/access';
export const runtime = 'nodejs';
export async function GET() {
  try {
    return Response.json(await getOverview(), {
      headers: { 'Cache-Control': 'private, no-store' }
    });
  } catch (error) {
    return errorResponse(error);
  }
}
