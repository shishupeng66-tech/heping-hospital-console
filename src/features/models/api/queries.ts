import { queryOptions, mutationOptions } from '@tanstack/react-query';
import { getModels, mutateModels } from './service';
export const modelQueries = {
  all: () => ['model-management'] as const,
  list: (page = 1) =>
    queryOptions({ queryKey: ['model-management', page], queryFn: () => getModels(page) })
};
export const modelMutations = { update: () => mutationOptions({ mutationFn: mutateModels }) };
