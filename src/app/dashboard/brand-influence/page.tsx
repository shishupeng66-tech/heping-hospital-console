import { Suspense } from 'react';
import { headers } from 'next/headers';
import { HydrationBoundary, dehydrate } from '@tanstack/react-query';
import { requireUser } from '@/lib/auth/server';
import { getQueryClient } from '@/lib/query-client';
import { getBrandDataset } from '@/features/brand-influence/api/data';
import { brandQueries } from '@/features/brand-influence/api/queries';
import { BrandDashboard } from '@/features/brand-influence/components/brand-dashboard';
export const metadata = { title: '品牌影响力 · 仪表盘' };
export default async function Page() {
  await requireUser();
  const query = getQueryClient();
  const requestHeaders = await headers();
  await query.query({
    ...brandQueries.dashboard(),
    queryFn: () => getBrandDataset(requestHeaders)
  });
  return (
    <HydrationBoundary state={dehydrate(query)}>
      <Suspense fallback={<p role='status'>正在加载品牌样本…</p>}>
        <BrandDashboard />
      </Suspense>
    </HydrationBoundary>
  );
}
