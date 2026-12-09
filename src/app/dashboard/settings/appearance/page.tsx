import { requireUser } from '@/lib/auth/server';
import { AppearanceSettings } from '@/features/settings/components/appearance-settings';

export const metadata = {
  title: '外观设置'
};

export default async function Page() {
  await requireUser();

  return <AppearanceSettings />;
}
