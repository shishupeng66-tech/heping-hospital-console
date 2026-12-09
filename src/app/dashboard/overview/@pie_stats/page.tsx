import { requireUser } from '@/lib/auth/server';
import { delay } from '@/constants/mock-api';
import { PieGraph } from '@/features/overview/components/pie-graph';

export default async function Stats() {
  await requireUser();

  await delay(1000);
  return <PieGraph />;
}
