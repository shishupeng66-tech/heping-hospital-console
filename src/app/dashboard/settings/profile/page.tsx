import { requireUser } from '@/lib/auth/server';
import { ProfileSettings } from '@/features/settings/components/profile-settings';

export const metadata = {
  title: 'Dashboard: Profile settings'
};

export default async function Page() {
  await requireUser();

  return <ProfileSettings />;
}
