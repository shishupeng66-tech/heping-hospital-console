import { requireUser } from '@/lib/auth/server';
import StatesViewPage from '@/features/elements/components/states-view-page';

export const metadata = {
  title: '错误与空状态'
};

export default async function Page() {
  await requireUser();

  return <StatesViewPage />;
}
