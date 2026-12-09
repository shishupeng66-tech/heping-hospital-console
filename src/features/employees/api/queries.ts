import { queryOptions, mutationOptions } from '@tanstack/react-query';
import { getEmployees, createEmployee, mutateEmployee } from './service';
export const employeeQueries = {
  all: () => ['employees'] as const,
  list: (search: string, page: number) =>
    queryOptions({
      queryKey: ['employees', search, page] as const,
      queryFn: () => getEmployees(search, page)
    })
};
export const employeeMutations = {
  create: () => mutationOptions({ mutationFn: createEmployee }),
  update: () =>
    mutationOptions({
      mutationFn: ({ id, value }: { id: string; value: unknown }) => mutateEmployee(id, value)
    })
};
