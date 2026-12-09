import { requireUser } from '@/lib/auth/server';
import { NotificationSettings } from '@/features/settings/components/notification-settings';

export const metadata = {
  title: '通知设置'
};

export default async function Page() {
  await requireUser();

  return <NotificationSettings />;
}
