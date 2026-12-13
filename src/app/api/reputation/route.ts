import { getReputation, updateReputation } from '@/features/reputation/api/data';
import { checkOrigin, errorResponse } from '@/lib/auth/access';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  try {
    return Response.json(await getReputation(request.headers), {
      headers: { 'Cache-Control': 'private, no-store' }
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PATCH(request: Request) {
  try {
    checkOrigin(request);
    const raw = await request.text();
    if (raw.length > 8192) return Response.json({ error: '请求过大' }, { status: 413 });
    return Response.json(await updateReputation(request.headers, JSON.parse(raw)));
  } catch (e) {
    return errorResponse(e);
  }
}
