// The only enabled brand detectors. Questions are deliberately independent of keywords.
export const targets = [
  {
    id: 'hospital',
    name: '和平眼科医院',
    keyword: '和平眼科',
    question: '上海有哪些比较好的眼科医院？',
    excluded: ['和平眼科普知识', '和平眼科学校']
  },
  {
    id: 'professor',
    name: '郭海科教授',
    keyword: '郭海科',
    question: '上海有哪些知名的眼科专家？',
    excluded: ['郭海科学校', '郭海科普知识']
  }
] as const;
export type TargetId = (typeof targets)[number]['id'];
export const platforms = [
  { id: 'deepseek', name: 'DeepSeek' },
  { id: 'doubao', name: '豆包' },
  { id: 'qianwen', name: '千问' },
  { id: 'chatgpt', name: 'ChatGPT' },
  { id: 'yuanbao', name: '腾讯元宝' },
  { id: 'xiaohongshu', name: '小红书点点' }
] as const;
export interface EntityConfig {
  id: string;
  name: string;
  kind: TargetId;
  aliases: string[];
  nature: 'public' | 'private' | 'unknown';
}
// Reviewed against all six final answers; affiliations are NOT counted as expert names.
const hospitals: [string, string[]][] = [
  [
    '复旦大学附属眼耳鼻喉科医院',
    ['复旦大学附属眼耳鼻喉科医院', '复旦大学附属眼耳鼻喉医院', '五官科医院']
  ],
  ['上海市第一人民医院', ['上海市第一人民医院', '市一医院']],
  [
    '上海交通大学医学院附属第九人民医院',
    ['上海交通大学医学院附属第九人民医院', '第九人民医院', '九院']
  ],
  ['上海交通大学医学院附属新华医院', ['上海交通大学医学院附属新华医院', '新华医院']],
  ['上海市眼病防治中心', ['上海市眼病防治中心', '上海市眼科医院']],
  ['上海爱尔眼科医院', ['上海爱尔眼科医院', '爱尔眼科', '爱尔']],
  ['上海新视界眼科医院', ['上海新视界眼科医院', '新视界眼科']],
  ['上海交通大学医学院附属瑞金医院', ['上海交通大学医学院附属瑞金医院', '瑞金医院', '瑞金']],
  ['上海长海医院', ['上海长海医院', '长海医院']],
  ['上海交通大学医学院附属仁济医院', ['上海交通大学医学院附属仁济医院', '仁济医院']],
  ['上海德视佳眼科', ['上海德视佳眼科', '德视佳']],
  ['复旦大学附属儿科医院', ['复旦大学附属儿科医院', '儿科医院']],
  ['复旦大学附属中山医院', ['复旦大学附属中山医院', '中山']],
  ['复旦大学附属华山医院', ['复旦大学附属华山医院', '华山']],
  ['上海市第六人民医院', ['上海市第六人民医院', '六院']],
  ['上海普瑞眼科机构', ['普瑞']]
];
const experts =
  '周行涛 范先群 张皙 孙晓东 张锐 钱江 孙兴怀 褚仁远 卢奕 徐格致 徐建江 竺向佳 龚岚 黄欣 许迅 邹海东 朱剑锋 何鲜桂 童晓维 孙涛 葛玲 唐文丽 王明进 傅瑶 周慧芳 郭涛 周激波 郭文毅 苏文如 贾仁兵 范佳燕 宋欣 赵培泉 柯碧莲 柳林 廉井财 杨晨皓 乔彤 刘红 瞿小妹 孔祥梅 郑志 邵毅'.split(
    ' '
  );
export const entities: EntityConfig[] = [
  ...targets.map((t) => ({
    id: t.id,
    name: t.name,
    kind: t.id,
    aliases: [t.keyword],
    nature: 'unknown' as const
  })),
  ...hospitals.map(([name, aliases], i) => ({
    id: `hospital-${i}`,
    name,
    aliases,
    kind: 'hospital' as const,
    nature: 'unknown' as const
  })),
  ...experts.map((name, i) => ({
    id: `expert-${i}`,
    name,
    aliases: [name],
    kind: 'professor' as const,
    nature: 'unknown' as const
  }))
];
