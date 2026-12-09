'use client';

import Link from 'next/link';
import { GoBackButton } from '@/components/go-back-button';
import { Icons } from '@/components/icons';
import { StatusPage } from '@/components/status-page';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// The copy and actions for each full-page state, shared by the route files
// (not-found.tsx, error.tsx, maintenance), access fallbacks and the Elements showcase.

const dashboardLink = (
  <Link href='/dashboard/overview' className={cn(buttonVariants())}>
    返回工作台
  </Link>
);

export function NotFoundState({
  title = '页面不存在',
  description = '你访问的页面不存在或已移动，请检查地址或返回工作台。',
  className
}: {
  title?: string;
  description?: string;
  className?: string;
}) {
  return (
    <StatusPage
      className={className}
      code='404'
      title={title}
      description={description}
      actions={
        <>
          <GoBackButton />
          {dashboardLink}
        </>
      }
    />
  );
}

export function ErrorState({
  digest,
  onRetry,
  retrying = false,
  className
}: {
  /** Next's server error digest: matches the server log entry, safe to show users */
  digest?: string;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}) {
  return (
    <StatusPage
      className={className}
      code='500'
      title='出现了问题'
      description='页面加载时出现意外错误。请重试；若仍无法加载，请联系管理员。'
      actions={
        <>
          {onRetry && (
            <Button onClick={onRetry} disabled={retrying}>
              {retrying && <Icons.spinner className='animate-spin' />}
              {retrying ? 'Retrying…' : '重试'}
            </Button>
          )}
          <Link href='/dashboard/overview' className={cn(buttonVariants({ variant: 'outline' }))}>
            返回工作台
          </Link>
        </>
      }
      footer={
        digest && (
          <p className='text-muted-foreground text-xs'>
            错误编号： <span className='font-mono'>{digest}</span>
          </p>
        )
      }
    />
  );
}

export function ForbiddenState({ className }: { className?: string }) {
  return (
    <StatusPage
      className={className}
      code='403'
      title='访问受限'
      description='你没有访问此页面的权限，请联系管理员。'
      actions={
        <>
          <GoBackButton />
          {dashboardLink}
        </>
      }
    />
  );
}

export function MaintenanceState({ className }: { className?: string }) {
  return (
    <StatusPage
      className={className}
      icon={<Icons.settings />}
      title='系统正在维护'
      description='我们正在升级工作台，系统将很快恢复，已保存的数据不会受到影响。'
      actions={
        <Button variant='outline' onClick={() => window.location.reload()}>
          重新检查
        </Button>
      }
      footer={<p className='text-muted-foreground text-xs'>通常会在 30 分钟内完成。</p>}
    />
  );
}
