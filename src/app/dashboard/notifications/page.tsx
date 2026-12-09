import { requireUser } from '@/lib/auth/server';
import NotificationsPage from '@/features/notifications/components/notifications-page';

export const metadata = {
  title: '通知'
};

export default async function Page() {
  await requireUser();

  return <NotificationsPage />;
}
