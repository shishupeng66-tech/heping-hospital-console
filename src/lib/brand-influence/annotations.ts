// Human review, scoped to an exact date/platform/question AND verbatim evidence.
// These semantic labels never replace the deterministic keyword detector.
export const annotations = [
  {
    platform: 'doubao',
    date: '2026-12-12',
    target: 'hospital',
    recommendation: 'solo',
    sentiment: 'positive',
    evidence:
      '#### 3. 上海和平眼科医院\n上海较早成立的私立眼科机构，与多家公立三甲医院有学科合作。\n- **核心优势**：斜弱视、眼底病、白内障诊疗经验丰富，视光项目齐全，就诊预约难度低于公立三甲，适合常规眼病和屈光矫正需求。',
    reason:
      '在私立列表中第3位设独立小节，明确介绍服务优势；此处“单独推荐”指有独立介绍，并非唯一或排他推荐。',
    position: '私立医院列表第3位',
    impressions: [
      '斜弱视',
      '眼底病',
      '白内障',
      '诊疗经验丰富',
      '视光项目齐全',
      '就诊预约难度低于公立三甲',
      '屈光矫正'
    ]
  },
  {
    platform: 'qianwen',
    date: '2026-12-12',
    target: 'hospital',
    recommendation: 'listed',
    sentiment: 'neutral',
    evidence:
      '**民营眼科机构**：和平眼科、爱尔、普瑞等在近视手术、白内障方面也有开展，部分为医保定点。',
    reason:
      '与爱尔、普瑞同列，客观描述开展项目，没有单独推荐目标医院；部分医保定点描述不能归属于具体机构。',
    position: '按特殊需求可考虑的医院 / 民营眼科机构',
    impressions: ['近视手术', '白内障']
  }
] as const;
