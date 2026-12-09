'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import { DeviceDonut } from './widgets';

/** Sessions by device as a donut chart with a legend. */
export function PieGraph() {
  return (
    <Card className='h-full'>
      <CardHeader>
        <CardTitle>设备分布</CardTitle>
        <CardDescription>各类设备的访问次数</CardDescription>
      </CardHeader>
      <CardContent className='flex flex-1 flex-col justify-center'>
        <DeviceDonut className='max-w-36' />
      </CardContent>
    </Card>
  );
}
