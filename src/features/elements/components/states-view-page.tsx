'use client';

import Link from 'next/link';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import PageContainer from '@/components/layout/page-container';
import {
  ErrorState,
  ForbiddenState,
  MaintenanceState,
  NotFoundState
} from '@/components/status-states';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@/components/ui/empty';
import { cn } from '@/lib/utils';

const PAGES = [
  {
    title: '页面不存在',
    file: 'app/not-found.tsx, app/dashboard/not-found.tsx',
    href: '/dashboard/this-page-does-not-exist',
    state: <NotFoundState />
  },
  {
    title: '出现了问题',
    file: 'app/dashboard/error.tsx, app/error.tsx',
    state: <ErrorState digest='4183057621' onRetry={() => toast.info('Retrying…')} />
  },
  {
    title: '访问受限',
    file: 'PageContainer access={false}',
    state: <ForbiddenState />
  },
  {
    title: '维护中',
    file: 'app/maintenance/page.tsx',
    href: '/maintenance',
    state: <MaintenanceState />
  }
];

const demo = () => toast.info('演示操作');

export default function StatesViewPage() {
  return (
    <PageContainer
      pageTitle='错误与空状态'
      pageDescription='查看工作台使用的错误页面与空状态示例。'
    >
      <div className='flex flex-col gap-10'>
        <section className='flex flex-col gap-4'>
          <h3 className='text-lg font-medium'>完整页面状态</h3>
          <div className='grid gap-4 lg:grid-cols-2'>
            {PAGES.map((page) => (
              <Card key={page.title}>
                <CardHeader>
                  <CardTitle>{page.title}</CardTitle>
                  <CardDescription className='font-mono text-xs'>{page.file}</CardDescription>
                  {page.href && (
                    <CardAction>
                      <Link
                        href={page.href}
                        className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
                      >
                        打开页面
                        <Icons.externalLink />
                      </Link>
                    </CardAction>
                  )}
                </CardHeader>
                <CardContent>
                  <div className='bg-background rounded-lg border px-4 py-10'>{page.state}</div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className='flex flex-col gap-4'>
          <h3 className='text-lg font-medium'>空状态</h3>
          <div className='grid gap-4 md:grid-cols-2'>
            <Empty className='border'>
              <EmptyHeader>
                <EmptyMedia variant='icon'>
                  <Icons.product />
                </EmptyMedia>
                <EmptyTitle>暂无产品</EmptyTitle>
                <EmptyDescription>添加第一个产品，开始管理库存和销售。</EmptyDescription>
              </EmptyHeader>
              <EmptyContent className='flex-row justify-center'>
                <Link href='/dashboard/product/new' className={cn(buttonVariants({ size: 'sm' }))}>
                  <Icons.add />
                  新增产品
                </Link>
                <Button variant='outline' size='sm' onClick={demo}>
                  <Icons.upload />
                  导入 CSV
                </Button>
              </EmptyContent>
            </Empty>

            <Empty className='border'>
              <EmptyHeader>
                <EmptyMedia variant='icon'>
                  <Icons.search />
                </EmptyMedia>
                <EmptyTitle>未找到“无线”相关结果</EmptyTitle>
                <EmptyDescription>请尝试其他关键词，或清除筛选查看全部内容。</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant='outline' size='sm' onClick={demo}>
                  清除筛选
                </Button>
              </EmptyContent>
            </Empty>

            <Empty className='border'>
              <EmptyHeader>
                <EmptyMedia variant='icon'>
                  <Icons.checks />
                </EmptyMedia>
                <EmptyTitle>所有事项均已处理</EmptyTitle>
                <EmptyDescription>目前没有待处理的任务。</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Link
                  href='/dashboard/kanban'
                  className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
                >
                  打开任务看板
                  <Icons.arrowRight />
                </Link>
              </EmptyContent>
            </Empty>

            <Empty className='border'>
              <EmptyHeader>
                <EmptyMedia variant='icon'>
                  <Icons.teams />
                </EmptyMedia>
                <EmptyTitle>邀请团队成员</EmptyTitle>
                <EmptyDescription>邀请成员一起协作，共享项目与工作台。</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button size='sm' onClick={demo}>
                  <Icons.send />
                  发送邀请
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        </section>
      </div>
    </PageContainer>
  );
}
