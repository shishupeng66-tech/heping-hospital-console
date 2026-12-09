import { requireUser } from '@/lib/auth/server';
import { redirect } from 'next/navigation';

export default async function Dashboard() {
  const {
    user: { id: userId }
  } = await requireUser();

  if (!userId) {
    return redirect('/auth/sign-in');
  } else {
    redirect('/dashboard/overview');
  }
}
