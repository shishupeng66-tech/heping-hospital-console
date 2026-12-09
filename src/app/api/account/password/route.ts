import { employees } from '@/features/employees/api/data';
import { checkOrigin, errorResponse } from '@/lib/auth/access';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    return await employees.changePassword(request.headers, await request.json());
  } catch (error) {
    return errorResponse(error);
  }
}
