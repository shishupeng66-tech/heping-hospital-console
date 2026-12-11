import 'server-only';
import { localAuth } from '@/lib/auth';
import { getIdentity, AccessError } from '@/lib/auth/access';
import { activityStore } from '@/lib/activities/store';
import { syncActivities } from '@/lib/activities/sync';
import type { ActivityDashboardData } from './types';
export async function getActivityDashboard(headers: Headers): Promise<ActivityDashboardData> {
  const identity = await getIdentity(localAuth, headers);
  const store = activityStore(),
    snapshot = store.latest();
  return {
    snapshotId: snapshot?.id ?? null,
    syncedAt: snapshot?.syncedAt ?? null,
    parsed: snapshot?.parsed ?? null,
    verification: snapshot?.verification ?? null,
    sync: store.status(),
    canSync: identity.user.role === 'admin'
  };
}
export async function manuallySyncActivities(headers: Headers) {
  const identity = await getIdentity(localAuth, headers);
  if (identity.user.role !== 'admin') throw new AccessError(403, '仅管理员可以同步活动数据');
  return syncActivities('manual');
}
