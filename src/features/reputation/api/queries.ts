import { queryOptions, mutationOptions } from '@tanstack/react-query';
import { analyzeReputation, fetchReputation, patchReputation } from './service';
export const reputationQueries = {
  dashboard: () =>
    queryOptions({
      queryKey: ['reputation-v1'],
      queryFn: fetchReputation,
      staleTime: 30000,
      refetchInterval: 30000,
      refetchIntervalInBackground: false
    })
};
export const reputationMutations = {
  update: () => mutationOptions({ mutationFn: patchReputation }),
  analyze: () => mutationOptions({ mutationFn: analyzeReputation })
};
