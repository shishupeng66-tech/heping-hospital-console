import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { apiIdentity } from '@/lib/auth/server';
import { getActivityDashboard } from '@/features/activities/api/data';
import { getBrandDataset } from '@/features/brand-influence/api/data';
import { getReputation } from '@/features/reputation/api/data';
import { buildOverview } from './aggregate';

// Request-scoped only: no cross-user cache, background job, sync or AI call.
export const getOverview = cache(async () => {
  await apiIdentity();
  const requestHeaders = await headers();
  const [activity, geo, reputation] = await Promise.allSettled([
    getActivityDashboard(requestHeaders),
    getBrandDataset(requestHeaders),
    getReputation(requestHeaders)
  ]);
  return buildOverview(
    activity.status === 'fulfilled' ? activity.value : null,
    geo.status === 'fulfilled' ? geo.value : null,
    reputation.status === 'fulfilled' ? reputation.value : null,
    new Date().toISOString(),
    [
      activity.status === 'rejected' ? '活动数据读取失败' : '',
      geo.status === 'rejected' ? 'GEO数据读取失败' : '',
      reputation.status === 'rejected' ? '口碑数据读取失败' : ''
    ].filter(Boolean)
  );
});
