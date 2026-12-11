import { Suspense } from 'react';
import { headers } from 'next/headers';
import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { requireUser } from '@/lib/auth/server';
import { getQueryClient } from '@/lib/query-client';
import { getActivityDashboard } from '@/features/activities/api/data';
import { activityQueries } from '@/features/activities/api/queries';
import { ActivityDashboard } from '@/features/activities/components/activity-dashboard';
export const metadata = { title: '活动数据 · 仪表盘' };
export default async function Page() {
  await requireUser();
  const query = getQueryClient(),
    requestHeaders = await headers();
  await query.query({
    ...activityQueries.dashboard(),
    queryFn: () => getActivityDashboard(requestHeaders)
  });
  return (
    <HydrationBoundary state={dehydrate(query)}>
      <Suspense fallback={<p role='status'>正在加载活动数据…</p>}>
        <ActivityDashboard />
      </Suspense>
    </HydrationBoundary>
  );
}
