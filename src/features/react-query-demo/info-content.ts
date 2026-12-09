import type { InfobarContent } from '@/components/ui/infobar';

export const reactQueryInfoContent: InfobarContent = {
  title: '数据请求模式',
  sections: [
    {
      title: '服务端预取',
      description: '服务端预先获取数据，通过 HydrationBoundary 传递缓存，减少首次加载时的等待。',
      links: [
        {
          title: 'TanStack Query 服务端渲染文档',
          url: 'https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr'
        }
      ]
    },
    {
      title: '查询配置',
      description:
        '查询键和请求函数定义在共享配置中，由服务端预取与客户端查询共同使用，保持数据一致。',
      links: [
        {
          title: '查询配置接口',
          url: 'https://tanstack.com/query/latest/docs/framework/react/reference/queryOptions'
        }
      ]
    },
    {
      title: '异步查询',
      description: '客户端结合异步查询和服务端预取显示数据，仅在缓存过期、重新请求时显示加载状态。',
      links: []
    },
    {
      title: '乐观更新',
      description: '请求完成前先更新界面，失败时恢复原状态，完成后重新获取最新数据。',
      links: [
        {
          title: '乐观更新指南',
          url: 'https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates'
        }
      ]
    }
  ]
};
