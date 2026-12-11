import type { BrandDataset } from './types';
export async function fetchBrandDataset(): Promise<BrandDataset> {
  const response = await fetch('/api/brand-influence', { cache: 'no-store' });
  if (!response.ok) throw new Error('品牌样本读取失败，请确认登录与本地样本配置');
  return response.json();
}
