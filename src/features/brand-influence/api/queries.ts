import { queryOptions } from '@tanstack/react-query';
import { fetchBrandDataset } from './service';
export const brandQueries = {
  dashboard: () =>
    queryOptions({
      queryKey: ['brand-influence-v1'],
      queryFn: fetchBrandDataset,
      staleTime: 30000,
      refetchInterval: 30000,
      refetchIntervalInBackground: false
    })
};
