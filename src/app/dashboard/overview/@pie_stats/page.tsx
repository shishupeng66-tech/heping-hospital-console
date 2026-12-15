import { requireUser } from '@/lib/auth/server';
import { PieGraph } from '@/features/overview/components/pie-graph';

export default async function Stats() {
  await requireUser();

  return <PieGraph />;
}
