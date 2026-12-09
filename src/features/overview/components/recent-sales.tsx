'use client';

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
  return (
    <Card className='h-full'>
      <CardHeader>
        <CardTitle>近期销售</CardTitle>
        <CardDescription>本月完成 265 笔销售</CardDescription>
        <CardAction>
          <Button variant='ghost' size='sm'>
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
