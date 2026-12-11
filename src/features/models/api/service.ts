import type { ModelOverview } from './types';
async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store'
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '操作失败');
  return data;
}
export function getModels(page = 1) {
  return request<ModelOverview>(`/api/models?page=${page}`);
}
export function mutateModels(value: { action: string; value?: unknown }) {
  return request<{ success?: boolean; models?: string[]; text?: string }>('/api/models', {
    method: 'POST',
    body: JSON.stringify(value)
  });
}
