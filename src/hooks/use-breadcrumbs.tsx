'use client';
import { usePathname } from 'next/navigation';
import { useMemo } from 'react';
const routeLabels: Record<string, string> = {
  dashboard: '仪表盘',
  overview: '总览',
  activities: '活动数据',
  reputation: '品牌口碑与舆情',
  xiaohongshu: '小红书',
  douyin: '抖音',
  wechat: '微信公众号',
  channels: '微信视频号',
  'brand-influence': '品牌影响力',
  product: '产品管理',
  new: '新建',
  users: '用户列表',
  kanban: '任务看板',
  chat: '消息',
  'ai-chat': 'AI 对话',
  notifications: '通知',
  profile: '个人资料',
  settings: '设置',
  account: '账号',
  appearance: '外观',
  forms: '表单示例',
  basic: '基础表单',
  'multi-step': '分步表单',
  'sheet-form': '抽屉与弹窗',
  advanced: '高级表单',
  'react-query': '数据请求示例',
  elements: '组件示例',
  icons: '图标库',
  states: '错误与空状态',
  system: '系统管理',
  employees: '员工管理',
  models: '模型管理',
  workspaces: '工作区',
  team: '团队',
  billing: '账单',
  exclusive: '专属功能',
  employee: '员工'
};
export function useBreadcrumbs() {
  const pathname = usePathname();
  return useMemo(
    () =>
      pathname
        .split('/')
        .filter(Boolean)
        .map((segment, index, segments) => ({
          title: routeLabels[segment] || '详情',
          link: `/${segments.slice(0, index + 1).join('/')}`
        })),
    [pathname]
  );
}
