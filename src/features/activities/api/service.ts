import type { ActivityDashboardData } from './types';
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, cache: 'no-store' });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || '活动数据请求失败');
  return value;
}
export function fetchActivityDashboard() {
  return request<ActivityDashboardData>('/api/activities');
}
export function requestActivitySync() {
  return request<{ status: string; activityCount?: number; unchanged?: boolean }>(
    '/api/activities/sync',
    { method: 'POST' }
  );
}
