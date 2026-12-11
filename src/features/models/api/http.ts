import { ModelError } from '@/lib/models/gateway';
import { errorResponse } from '@/lib/auth/access';
export function modelErrorResponse(error: unknown) {
  if (error instanceof ModelError)
    return Response.json(
      { error: error.message },
      { status: error.status, headers: { 'Cache-Control': 'no-store' } }
    );
  return errorResponse(error);
}
export async function readModelBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new ModelError(400, '请求内容不能为空');
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.length;
      if (bytes > 160000) {
        await reader.cancel();
        throw new ModelError(413, '请求内容过长');
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
