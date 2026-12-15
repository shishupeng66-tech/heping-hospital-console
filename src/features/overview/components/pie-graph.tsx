'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import Link from 'next/link';
import { useOverview } from './overview-context';
import { DeviceDonut } from './widgets';

/** Sessions by device as a donut chart with a legend. */
export function PieGraph() {
  const { data } = useOverview();
  return (
    <Card className='h-full'>
      <CardHeader>
        <CardTitle>
          <Link href='/dashboard/brand-influence'>AI品牌提及率</Link>
        </CardTitle>
        <CardDescription title='和平眼科医院；最新有效监测日；仅最终回答正文，辅助搜索/信源/过程不计提及率'>
          {data.geo.date ?? '待接入'} · 正文提及/未提及
        </CardDescription>
      </CardHeader>
      <CardContent className='flex flex-1 flex-col justify-center'>
        <DeviceDonut className='max-w-36' />
      </CardContent>
    </Card>
  );
}
