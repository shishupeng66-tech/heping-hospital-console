'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import Link from 'next/link';
import { useOverview } from './overview-context';
import { WeeklyBars } from './widgets';

/** Weekly visitors, new vs returning, as a stacked bar chart. */
export function BarGraph() {
  const { data } = useOverview();
  return (
    <Card className='h-full'>
      <CardHeader>
        <CardTitle>
          <Link href='/dashboard/reputation/xiaohongshu'>新媒体口碑分布</Link>
        </CardTitle>
        <CardDescription
          title={`和平眼科医院；全部历史已完成有效分类；正面、中性、负面；公众号/视频号待接入；数据更新：${data.reputation.updatedAt ?? '尚无'}`}
        >
          {data.unavailable.includes('口碑数据读取失败')
            ? '口碑数据读取失败'
            : '医院 · 全部历史 · 其余平台待接入'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <WeeklyBars className='h-44' />
      </CardContent>
    </Card>
  );
}
