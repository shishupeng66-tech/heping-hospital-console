import type { InfobarContent } from '@/components/ui/infobar';

export const workspacesInfoContent: InfobarContent = { title: '内部试点', sections: [] };

export const teamInfoContent: InfobarContent = { title: '内部试点', sections: [] };

export const billingInfoContent: InfobarContent = { title: '内部试点', sections: [] };

export const productInfoContent: InfobarContent = {
  title: '产品管理',
  sections: [
    {
      title: '总览',
      description: '在产品页管理产品目录，支持排序、筛选、分页和搜索。点击“新增”即可创建产品。',
      links: [
        {
          title: '产品管理指南',
          url: '#'
        }
      ]
    },
    {
      title: '新增产品',
      description: '点击页面顶部的“新增”，填写名称、描述、价格和分类，并上传产品图片。',
      links: [
        {
          title: '新增产品说明',
          url: '#'
        }
      ]
    },
    {
      title: '编辑产品',
      description: '通过产品表格的编辑操作打开表单，修改资料后提交保存。',
      links: [
        {
          title: '编辑产品指南',
          url: '#'
        }
      ]
    },
    {
      title: '删除产品',
      description: '在产品列表中点击删除，确认后将从目录中移除该产品。',
      links: [
        {
          title: '产品删除规则',
          url: '#'
        }
      ]
    },
    {
      title: '表格功能',
      description: '表格支持点击列标题排序、设置筛选条件、分页浏览和关键词搜索，便于管理大量产品。',
      links: [
        {
          title: '表格功能说明',
          url: '#'
        },
        {
          title: '排序与筛选指南',
          url: '#'
        }
      ]
    },
    {
      title: '产品字段',
      description: '产品资料包括名称、描述、价格、分类和图片，可在创建或编辑时填写。',
      links: [
        {
          title: '产品字段说明',
          url: '#'
        }
      ]
    }
  ]
};
