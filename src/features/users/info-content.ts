import type { InfobarContent } from '@/components/ui/infobar';

export const usersInfoContent: InfobarContent = {
  title: '用户列表：查询与地址栏状态同步',
  sections: [
    {
      title: '总览',
      description: '本页演示客户端查询与地址栏参数同步，两种数据获取方式复用同一套表格与筛选组件。',
      links: [
        {
          title: 'TanStack Query 服务端渲染文档',
          url: 'https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr'
        }
      ]
    },
    {
      title: '服务端预取与客户端数据恢复',
      description:
        '服务端读取查询参数、预取数据并传递缓存，客户端读取相同参数，以一致的筛选条件获取数据。',
      links: []
    },
    {
      title: '地址栏状态同步',
      description: '分页、搜索和角色筛选会同步到地址栏。筛选条件变化后，表格自动重新获取对应数据。',
      links: [
        {
          title: 'nuqs 使用文档',
          url: 'https://nuqs.47ng.com'
        }
      ]
    },
    {
      title: '产品与用户列表的查询方式',
      description:
        '产品和用户列表都根据地址栏参数获取数据。客户端查询方式支持后台刷新、共享缓存与乐观更新。',
      links: []
    }
  ]
};
