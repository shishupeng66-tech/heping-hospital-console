import { employees } from '@/features/employees/api/data';
import { checkOrigin, errorResponse } from '@/lib/auth/access';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const page = Math.max(1, Math.min(100000, Number(params.get('page')) || 1));
    return Response.json(
      await employees.list(request.headers, params.get('search') || '', Math.floor(page))
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    await employees.create(request.headers, await request.json());
    return Response.json({ success: true }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
