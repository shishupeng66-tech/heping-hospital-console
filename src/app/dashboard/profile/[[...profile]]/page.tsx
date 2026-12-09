import { requireUser } from '@/lib/auth/server';
import ProfileViewPage from '@/features/profile/components/profile-view-page';

export const metadata = {
  title: '个人资料'
};

export default async function Page() {
  await requireUser();

  return <ProfileViewPage />;
}
