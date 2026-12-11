import { queryOptions, mutationOptions } from '@tanstack/react-query';
import { fetchActivityDashboard, requestActivitySync } from './service';
export const activityQueries = {
  all: () => ['activities-v1'] as const,
  dashboard: () =>
    queryOptions({
      queryKey: ['activities-v1'],
      queryFn: fetchActivityDashboard,
      refetchInterval: 20000,
      staleTime: 10000
    })
};
export const activityMutations = {
  sync: () => mutationOptions({ mutationFn: requestActivitySync })
};
