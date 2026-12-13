import { analyzeReputationData } from '@/features/reputation/api/data';
import { checkOrigin, errorResponse } from '@/lib/auth/access';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const raw = await request.text();
    if (raw.length > 4096) return Response.json({ error: '请求过大' }, { status: 413 });
    return Response.json(await analyzeReputationData(request.headers, JSON.parse(raw || '{}')));
  } catch (e) {
    return errorResponse(e);
  }
}
