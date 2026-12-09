import { Suspense } from 'react';
import { HydrationBoundary, dehydrate } from '@tanstack/react-query';
import { headers } from 'next/headers';
import { requireAdministrator } from '@/lib/auth/server';
import { getQueryClient } from '@/lib/query-client';
import { employees } from '@/features/employees/api/data';
import { employeeQueries } from '@/features/employees/api/queries';
import { EmployeeManagement } from '@/features/employees/components/employee-management';
export default async function Page({
  searchParams
}: {
  searchParams: Promise<{ search?: string; page?: string }>;
}) {
  const { user } = await requireAdministrator();
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page || '1', 10) || 1);
  const search = params.search || '';
  const requestHeaders = await headers();
  const queryClient = getQueryClient();
  await queryClient.query({
    ...employeeQueries.list(search, page),
    queryFn: () => employees.list(requestHeaders, search, page)
  });
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <Suspense fallback={<p role='status'>正在加载员工…</p>}>
        <EmployeeManagement currentUserId={user.id} />
      </Suspense>
    </HydrationBoundary>
  );
}
