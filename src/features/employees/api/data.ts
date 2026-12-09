import 'server-only';
import { localAuth } from '@/lib/auth';
import { accountService } from '@/lib/auth/accounts';
export const employees = accountService(localAuth);
