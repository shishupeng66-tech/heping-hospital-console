import { requireUser } from '@/lib/auth/server';
import { AccountSettings } from '@/features/settings/components/account-settings';

export const metadata = {
  title: '账号设置'
};

export default async function Page() {
  await requireUser();

  return <AccountSettings />;
}
