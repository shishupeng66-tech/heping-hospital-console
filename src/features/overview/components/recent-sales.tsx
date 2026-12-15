'use client';

import Link from 'next/link';
import { useOverview } from './overview-context';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card';

import { SalesList } from './widgets';

export function RecentSales() {
  const { period } = useOverview();
  return (
    <Card className='h-full'>
      <CardHeader>
        <CardTitle>近期活动</CardTitle>
        <CardDescription>近5场 · {period.label}</CardDescription>
        <CardAction>
          <Button
            variant='ghost'
            size='sm'
            render={<Link href='/dashboard/activities' aria-label='查看全部活动' />}
          >
            查看全部
            <Icons.arrowRight />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <SalesList />
      </CardContent>
    </Card>
  );
}
