import { requireUser } from '@/lib/auth/server';
import { redirect } from 'next/navigation';

export default async function Page() {
  await requireUser();

  redirect('/dashboard/forms/basic');
}
