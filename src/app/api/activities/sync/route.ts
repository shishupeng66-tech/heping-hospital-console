import { manuallySyncActivities } from '@/features/activities/api/data';
import { checkOrigin, errorResponse } from '@/lib/auth/access';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const result = await manuallySyncActivities(request.headers);
    if (result.status === 'error') return Response.json({ error: result.error }, { status: 502 });
    if (result.status === 'busy' || result.status === 'cooldown')
      return Response.json(
        {
          error:
            result.status === 'busy' ? '正在同步，请稍后查看结果' : '刚刚已尝试同步，请稍后再试'
        },
        { status: 409 }
      );
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
