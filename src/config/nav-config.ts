import { NavGroup } from '@/types';

/**
 * Navigation configuration with RBAC support
 *
 * This configuration is used for both the sidebar navigation and Cmd+K bar.
 * Items are organized into groups, each rendered with a SidebarGroupLabel.
 *
 * RBAC Access Control:
 * Each navigation item can have an `access` property that controls visibility
 * based on permissions, plans, features, roles, and organization context.
 *
 * Examples:
 *
 * 1. Require organization:
 *    access: { requireOrg: true }
 *
 * 2. Require specific permission:
 *    access: { requireOrg: true, permission: 'org:teams:manage' }
 *
 * 3. Require specific plan:
 *    access: { plan: 'pro' }
 *
 * 4. Require specific feature:
 *    access: { feature: 'premium_access' }
 *
 * 5. Require specific role:
 *    access: { role: 'admin' }
 *
 * 6. Multiple conditions (all must be true):
 *    access: { requireOrg: true, permission: 'org:teams:manage', plan: 'pro' }
 *
 * Note: The `visible` function is deprecated but still supported for backward compatibility.
 * Use the `access` property for new items.
 */
export const navGroups: NavGroup[] = [
  {
    label: '系统管理',
    items: [
      {
        title: '模型管理',
        url: '/dashboard/system/models',
        icon: 'sparkles',
        access: { role: 'admin' },
        items: []
      },
      {
        title: '员工管理',
        url: '/dashboard/system/employees',
        icon: 'teams',
        access: { role: 'admin' },
        items: []
      }
    ]
  },
  {
    label: '总览',
    items: [
      {
        title: '仪表盘',
        url: '#',
        icon: 'dashboard',
        isActive: true,
        shortcut: ['d', 'd'],
        items: [
          { title: '活动数据', url: '/dashboard/activities', icon: 'dashboard' },
          { title: '品牌影响力', url: '/dashboard/brand-influence', icon: 'trendingUp' }
        ]
      },

      {
        title: '产品管理',
        url: '/dashboard/product',
        icon: 'product',
        shortcut: ['p', 'p'],
        isActive: false,
        items: []
      },
      {
        title: '用户列表',
        url: '/dashboard/users',
        icon: 'teams',
        shortcut: ['u', 'u'],
        isActive: false,
        items: []
      },
      {
        title: '任务看板',
        url: '/dashboard/kanban',
        icon: 'kanban',
        shortcut: ['k', 'k'],
        isActive: false,
        items: []
      },
      {
        title: '消息',
        url: '/dashboard/chat',
        icon: 'chat',
        shortcut: ['c', 'c'],
        isActive: false,
        items: []
      },
      {
        title: 'AI 对话',
        url: '/dashboard/ai-chat',
        icon: 'sparkles',
        shortcut: ['a', 'i'],
        isActive: false,
        items: []
      }
    ]
  },
  {
    label: '组件示例',
    items: [
      {
        title: '表单示例',
        url: '#',
        icon: 'forms',
        isActive: true,
        items: [
          {
            title: '基础表单',
            url: '/dashboard/forms/basic',
            icon: 'forms',
            shortcut: ['f', 'f']
          },
          {
            title: '分步表单',
            url: '/dashboard/forms/multi-step',
            icon: 'forms'
          },
          {
            title: '抽屉与弹窗',
            url: '/dashboard/forms/sheet-form',
            icon: 'forms'
          },
          {
            title: '高级表单',
            url: '/dashboard/forms/advanced',
            icon: 'forms'
          }
        ]
      },
      {
        title: '数据请求示例',
        url: '/dashboard/react-query',
        icon: 'code',
        isActive: false,
        items: []
      },
      {
        title: '图标库',
        url: '/dashboard/elements/icons',
        icon: 'palette',
        isActive: false,
        items: []
      },
      {
        title: '错误与空状态',
        url: '/dashboard/elements/states',
        icon: 'warning',
        isActive: false,
        items: []
      }
    ]
  },
  {
    label: '',
    items: [
      {
        title: '账号',
        url: '#',
        icon: 'account',
        isActive: true,
        items: [
          {
            title: '个人资料',
            url: '/dashboard/profile',
            icon: 'profile',
            shortcut: ['m', 'm']
          },
          {
            title: '通知',
            url: '/dashboard/notifications',
            icon: 'notification',
            shortcut: ['n', 'n']
          },
          {
            title: '设置',
            url: '/dashboard/settings',
            icon: 'settings',
            shortcut: ['s', 's']
          },

          {
            title: '登录',
            shortcut: ['l', 'l'],
            url: '/',
            icon: 'login'
          }
        ]
      }
    ]
  }
];
