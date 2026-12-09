/** Simplified Chinese display labels. Machine values and API contracts stay unchanged. */
const valueLabels: Record<string, string> = {
  beauty: '美妆产品',
  electronics: '电子产品',
  home: '家居园艺',
  sports: '运动户外',
  Active: '启用',
  Inactive: '停用',
  Invited: '待接受邀请',
  Developer: '开发人员',
  Designer: '设计人员',
  Manager: '经理',
  QA: '测试人员',
  DevOps: '运维人员',
  'Product Owner': '产品负责人',
  Electronics: '电子产品',
  Furniture: '家具',
  Clothing: '服装',
  Toys: '玩具',
  Groceries: '日用品',
  Books: '图书',
  Jewelry: '珠宝饰品',
  'Beauty Products': '美妆产品',
  high: '高优先级',
  medium: '中优先级',
  low: '低优先级',
  backlog: '待处理',
  inProgress: '进行中',
  review: '待审核',
  done: '已完成',
  desktop: '电脑端',
  mobile: '手机端',
  tablet: '平板端'
};
export function displayLabel(value: string) {
  return valueLabels[value] ?? value;
}
