import { employees } from '@/features/employees/api/data';
import { checkOrigin, errorResponse } from '@/lib/auth/access';
import { z } from 'zod';
export const runtime = 'nodejs';
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    checkOrigin(request);
    const { id } = await context.params;
    const body = z
      .discriminatedUnion('action', [
        z.object({ action: z.literal('update'), values: z.unknown() }).strict(),
        z.object({ action: z.literal('reset-password'), password: z.string() }).strict(),
        z.object({ action: z.literal('set-enabled'), enabled: z.boolean() }).strict()
      ])
      .parse(await request.json());
    if (body.action === 'update') await employees.update(request.headers, id, body.values);
    if (body.action === 'reset-password')
      await employees.resetPassword(request.headers, id, { password: body.password });
    if (body.action === 'set-enabled')
      await employees.setEnabled(request.headers, id, body.enabled);
    return Response.json({ success: true });
  } catch (error) {
    return errorResponse(error);
  }
}
