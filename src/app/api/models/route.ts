import { apiIdentity } from '@/lib/auth/server';
import { checkOrigin, AccessError } from '@/lib/auth/access';
import { modelOverview, manageModels } from '@/features/models/api/data';
import { modelErrorResponse, readModelBody } from '@/features/models/api/http';
import { testConnection } from '@/lib/models/invoke';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  try {
    const page = Math.max(
      1,
      Math.min(
        100000,
        Number.parseInt(new URL(request.url).searchParams.get('page') || '1', 10) || 1
      )
    );
    return Response.json(await modelOverview(request.headers, page), {
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    return modelErrorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const identity = await apiIdentity();
    if (identity.user.role !== 'admin') throw new AccessError(403, '仅管理员可以管理模型');
    const body = await readModelBody(request);
    if (typeof body === 'object' && body !== null && 'action' in body && body.action === 'test')
      return Response.json(
        await testConnection(`${identity.user.username} · ${identity.user.name}`, request.signal)
      );
    return Response.json(await manageModels(request.headers, body));
  } catch (error) {
    return modelErrorResponse(error);
  }
}
