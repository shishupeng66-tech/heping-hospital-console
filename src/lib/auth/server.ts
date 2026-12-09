import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { localAuth } from './index';
import { AccessError, getIdentity } from './access';

export async function requireUser() {
  try {
    return await getIdentity(localAuth, await headers());
  } catch (error) {
    if (error instanceof AccessError && error.message === 'PASSWORD_CHANGE_REQUIRED')
      redirect('/auth/change-password');
    if (error instanceof AccessError) redirect('/auth/sign-in');
    throw error;
  }
}
export async function requireAdministrator() {
  const identity = await requireUser();
  if (identity.user.role !== 'admin') redirect('/dashboard/overview');
  return identity;
}
export async function apiIdentity() {
  return getIdentity(localAuth, await headers());
}
