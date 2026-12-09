import type { EmployeeInput, Employee } from './types';
export interface EmployeeList {
  users: Employee[];
  total: number;
}
async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const value = await response.json();
  if (!response.ok) {
    if (response.status === 401) window.location.assign('/auth/sign-in');
    throw new Error(value.error || '操作失败');
  }
  return value;
}
export function getEmployees(search: string, page: number) {
  return request<EmployeeList>(
    `/api/employees?${new URLSearchParams({ search, page: String(page) })}`
  );
}
export function createEmployee(value: EmployeeInput) {
  return request('/api/employees', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value)
  });
}
export function mutateEmployee(id: string, value: unknown) {
  return request(`/api/employees/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value)
  });
}
