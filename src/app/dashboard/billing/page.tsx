import { requireUser } from '@/lib/auth/server';
import BillingView from './billing-view';

export default async function Page() {
  await requireUser();
  return <BillingView />;
}
