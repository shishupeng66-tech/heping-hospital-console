import { apiIdentity } from '@/lib/auth/server';
import { checkOrigin } from '@/lib/auth/access';
import { streamChat } from '@/lib/models/invoke';
import { readModelBody, modelErrorResponse } from '@/features/models/api/http';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const identity = await apiIdentity();
    return await streamChat(
      `${identity.user.username} · ${identity.user.name}`,
      await readModelBody(request),
      request.signal
    );
  } catch (error) {
    return modelErrorResponse(error);
  }
}
