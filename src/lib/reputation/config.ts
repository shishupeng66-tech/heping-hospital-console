import type { AlertRules } from '../../features/reputation/api/types.ts';
export const reputationBrands = [
  { id: 'hospital' as const, name: '和平眼科医院', keyword: '和平眼科' },
  { id: 'professor' as const, name: '郭海科教授', keyword: '郭海科' }
];
export const reputationPlatforms = [
  { id: 'xiaohongshu' as const, name: '小红书' },
  { id: 'douyin' as const, name: '抖音' },
  { id: 'wechat' as const, name: '微信公众号' },
  { id: 'channels' as const, name: '微信视频号' }
];
export const defaultRules: AlertRules = {
  positiveLikes: 500,
  positiveComments: 100,
  positiveDailyLikes: 200,
  negativeLikes: 100,
  negativeComments: 30,
  negativeDailyLikes: 50,
  negativeCommentGrowth: 10,
  medicalFeedback: true
};
export const sentimentNames = {
  positive: '正面',
  neutral: '中性',
  negative: '负面',
  unknown: '无法判断',
  irrelevant: '无关内容',
  pending: '品牌归属待核实'
};
