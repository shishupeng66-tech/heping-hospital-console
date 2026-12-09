'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import { WeeklyBars } from './widgets';

/** Weekly visitors, new vs returning, as a stacked bar chart. */
export function BarGraph() {
  return (
    <Card className='h-full'>
      <CardHeader>
        <CardTitle>每周访客</CardTitle>
        <CardDescription>新访客与回访访客</CardDescription>
      </CardHeader>
      <CardContent>
        <WeeklyBars className='h-44' />
      </CardContent>
    </Card>
  );
}
