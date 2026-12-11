import { Suspense } from 'react';
import { headers } from 'next/headers';
import { HydrationBoundary, dehydrate } from '@tanstack/react-query';
import { requireAdministrator } from '@/lib/auth/server';
import { getQueryClient } from '@/lib/query-client';
import { modelOverview } from '@/features/models/api/data';
import { modelQueries } from '@/features/models/api/queries';
import { ModelManagement } from '@/features/models/components/model-management';
export default async function Page() {
  await requireAdministrator();
  const query = getQueryClient();
  const requestHeaders = await headers();
  await query.query({ ...modelQueries.list(), queryFn: () => modelOverview(requestHeaders) });
  return (
    <HydrationBoundary state={dehydrate(query)}>
      <Suspense fallback={<p>正在加载模型配置…</p>}>
        <ModelManagement />
      </Suspense>
    </HydrationBoundary>
  );
}
