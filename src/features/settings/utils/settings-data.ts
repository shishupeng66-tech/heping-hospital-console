import * as z from 'zod';

// Demo settings. The forms start from these values and "save" with a short delay and a toast.
// To persist for real, swap saveSettings() for your API call (see features/products/api for the
// data layer pattern this kit uses).

export const profileSchema = z.object({
  name: z.string().trim().min(2, '姓名至少 2 个字符。').max(50),
  username: z
    .string()
    .trim()
    .min(3, '用户名至少 3 个字符。')
    .max(24, '用户名最多 24 个字符。')
    .regex(/^[a-z0-9_]+$/, '仅支持小写字母、数字和下划线。'),
  email: z.email('请输入有效的邮箱地址。'),
  bio: z.string().max(160, '简介最多 160 个字符。'),
  website: z.union([z.literal(''), z.url('请输入以 https:// 开头的完整网址')])
});

export type ProfileSettings = z.infer<typeof profileSchema>;

export const defaultProfile: ProfileSettings = {
  name: 'Demo User',
  username: 'demo_user',
  email: 'demo@example.com',
  bio: '使用现代组件构建高效工作台。',
  website: 'https://example.com'
};

// Usernames the demo treats as taken, to show an async field validator
export const TAKEN_USERNAMES = ['admin', 'root', 'support'];

export const accountSchema = z.object({
  language: z.string().min(1, '请选择语言。'),
  timezone: z.string().min(1, '请选择时区。'),
  dateFormat: z.string().min(1, '请选择日期格式。')
});

export type AccountSettings = z.infer<typeof accountSchema>;

export const defaultAccount: AccountSettings = {
  language: 'zh-CN',
  timezone: 'Asia/Shanghai',
  dateFormat: 'ymd'
};

export const LANGUAGES = [{ value: 'zh-CN', label: '简体中文' }];

export const TIMEZONES = [
  { value: 'Asia/Shanghai', label: '北京时间（中国标准时间）' },
  { value: 'America/Los_Angeles', label: '太平洋时间（洛杉矶）' },
  { value: 'America/Denver', label: '山地时间（丹佛）' },
  { value: 'America/Chicago', label: '中部时间（芝加哥）' },
  { value: 'America/New_York', label: '东部时间（纽约）' },
  { value: 'America/Sao_Paulo', label: '巴西利亚时间（圣保罗）' },
  { value: 'Europe/London', label: '格林威治时间（伦敦）' },
  { value: 'Europe/Berlin', label: '欧洲中部时间（柏林）' },
  { value: 'Africa/Nairobi', label: '东非时间（内罗毕）' },
  { value: 'Asia/Dubai', label: '海湾标准时间（迪拜）' },
  { value: 'Asia/Kolkata', label: '印度标准时间（加尔各答）' },
  { value: 'Asia/Singapore', label: '新加坡时间' },
  { value: 'Asia/Tokyo', label: '日本标准时间（东京）' },
  { value: 'Australia/Sydney', label: '澳大利亚东部时间（悉尼）' }
];

export const DATE_FORMATS = [
  { value: 'mdy', label: '12/31/2026' },
  { value: 'dmy', label: '31/12/2026' },
  { value: 'ymd', label: '2026-12-31' }
];

export const notificationsSchema = z.object({
  notifyAbout: z.string().min(1, '请选择通知范围。'),
  productUpdates: z.boolean(),
  weeklyDigest: z.boolean(),
  securityAlerts: z.boolean(),
  mentions: z.boolean(),
  comments: z.boolean(),
  taskUpdates: z.boolean()
});

export type NotificationSettings = z.infer<typeof notificationsSchema>;

export const defaultNotifications: NotificationSettings = {
  notifyAbout: 'mentions',
  productUpdates: true,
  weeklyDigest: false,
  securityAlerts: true,
  mentions: true,
  comments: true,
  taskUpdates: false
};

export const NOTIFY_ABOUT = [
  { value: 'all', label: '所有新动态' },
  { value: 'mentions', label: '私信与提及' },
  { value: 'none', label: '不接收通知' }
];

/** Stand-in for a real API call. */
export function saveSettings<T>(values: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(values), 600));
}
