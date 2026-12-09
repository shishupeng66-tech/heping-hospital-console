import { requireUser } from '@/lib/auth/server';
import { HydrationBoundary, dehydrate, noop } from '@tanstack/react-query';
import { getQueryClient } from '@/lib/query-client';
import { pokemonQueries } from '@/features/react-query-demo/api/queries';
import { PokemonInfo } from '@/features/react-query-demo/components/pokemon-info';
import PageContainer from '@/components/layout/page-container';
import { Suspense } from 'react';
import { PokemonSkeleton } from '@/features/react-query-demo/components/pokemon-skeleton';
import { reactQueryInfoContent } from '@/features/react-query-demo/info-content';

export const metadata = {
  title: '数据请求示例'
};

export default async function ReactQueryPage() {
  await requireUser();

  const queryClient = getQueryClient();

  // Prefetch on the server — data is ready before client JS loads
  void queryClient.query(pokemonQueries.detail(25)).catch(noop);

  return (
    <PageContainer
      pageTitle='数据请求示例'
      pageDescription='演示服务端预取、客户端数据恢复与异步查询。'
      infoContent={reactQueryInfoContent}
    >
      <HydrationBoundary state={dehydrate(queryClient)}>
        <Suspense fallback={<PokemonSkeleton />}>
          <PokemonInfo />
        </Suspense>
      </HydrationBoundary>
    </PageContainer>
  );
}
