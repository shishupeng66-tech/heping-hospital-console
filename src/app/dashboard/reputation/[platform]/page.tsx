import { Suspense } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { HydrationBoundary, dehydrate } from '@tanstack/react-query';
import { requireUser } from '@/lib/auth/server';
import { getQueryClient } from '@/lib/query-client';
import { getReputation } from '@/features/reputation/api/data';
import { reputationQueries } from '@/features/reputation/api/queries';
import { ReputationDashboard } from '@/features/reputation/components/reputation-dashboard';
import { reputationPlatforms } from '@/lib/reputation/config';
export const metadata = { title: '品牌口碑与舆情 · 仪表盘' };
export default async function Page({ params }: { params: Promise<{ platform: string }> }) {
  await requireUser();
  const { platform } = await params;
  const selected = reputationPlatforms.find((p) => p.id === platform);
  if (!selected) notFound();
  const query = getQueryClient(),
    h = await headers();
  await query.query({ ...reputationQueries.dashboard(), queryFn: () => getReputation(h) });
  return (
    <HydrationBoundary state={dehydrate(query)}>
      <Suspense fallback={<p role='status'>正在加载口碑样本…</p>}>
        <ReputationDashboard platform={selected.id} />
      </Suspense>
    </HydrationBoundary>
  );
}
