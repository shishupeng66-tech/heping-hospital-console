import { queryOptions, mutationOptions } from '@tanstack/react-query';
import { fetchReputation, patchReputation } from './service';
export const reputationQueries = {
  dashboard: () =>
    queryOptions({ queryKey: ['reputation-v1'], queryFn: fetchReputation, staleTime: 30000 })
};
export const reputationMutations = {
  update: () => mutationOptions({ mutationFn: patchReputation })
};
