'use client';
import { Suspense, useState } from 'react';
import { useSuspenseQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { parseAsInteger, useQueryState } from 'nuqs';
import { z } from 'zod';
import { toast } from 'sonner';
import { useAppForm } from '@/lib/form';
import { employeeQueries, employeeMutations } from '../api/queries';
import type { Employee } from '../api/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription
} from '@/components/ui/dialog';
import PageContainer from '@/components/layout/page-container';

type Action = { kind: 'create' } | { kind: 'edit' | 'reset' | 'status'; employee: Employee };
export function EmployeeManagement({ currentUserId }: { currentUserId: string }) {
  const [action, setAction] = useState<Action | null>(null);
  const [search, setSearch] = useQueryState('search', { defaultValue: '', shallow: true });
  const [page, setPage] = useQueryState(
    'page',
    parseAsInteger.withDefault(1).withOptions({ shallow: true })
  );
  return (
    <PageContainer
      pageTitle='员工管理'
      pageDescription='管理品牌部试点员工账号、角色及登录状态'
      pageHeaderAction={<Button onClick={() => setAction({ kind: 'create' })}>创建员工</Button>}
    >
      <Input
        aria-label='搜索员工'
        className='mb-4 max-w-sm'
        placeholder='搜索姓名或用户名/工号'
        value={search}
        onChange={(e) => {
          void setSearch(e.target.value);
          void setPage(1);
        }}
      />
      <Suspense fallback={<p role='status'>正在加载员工…</p>}>
        <EmployeeTable
          currentUserId={currentUserId}
          search={search}
          page={Math.max(1, page)}
          onPage={(p) => void setPage(p)}
          onAction={setAction}
        />
      </Suspense>
      <Dialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open) setAction(null);
        }}
      >
        <DialogContent className='sm:max-w-lg'>
          {action && (
            <EmployeeDialog
              key={action.kind + ('employee' in action ? action.employee.id : '')}
              action={action}
              currentUserId={currentUserId}
              onDone={() => setAction(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
function EmployeeTable({
  currentUserId,
  search,
  page,
  onPage,
  onAction
}: {
  currentUserId: string;
  search: string;
  page: number;
  onPage: (p: number) => void;
  onAction: (a: Action) => void;
}) {
  const { data } = useSuspenseQuery(employeeQueries.list(search, page));
  return (
    <>
      <div className='rounded-lg border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>姓名</TableHead>
              <TableHead>用户名/工号</TableHead>
              <TableHead>角色</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>密码状态</TableHead>
              <TableHead>操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.users.map((employee) => (
              <TableRow key={employee.id}>
                <TableCell>{employee.name}</TableCell>
                <TableCell>{employee.username}</TableCell>
                <TableCell>{employee.role === 'admin' ? '管理员' : '普通员工'}</TableCell>
                <TableCell>
                  <Badge variant={employee.banned ? 'secondary' : 'outline'}>
                    {employee.banned ? '已停用' : '已启用'}
                  </Badge>
                </TableCell>
                <TableCell>{employee.mustChangePassword ? '待首次改密' : '已设置'}</TableCell>
                <TableCell>
                  <div className='flex flex-wrap gap-2'>
                    <Button
                      size='sm'
                      variant='outline'
                      onClick={() => onAction({ kind: 'edit', employee })}
                    >
                      编辑
                    </Button>
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={employee.id === currentUserId}
                      onClick={() => onAction({ kind: 'reset', employee })}
                    >
                      重置密码
                    </Button>
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={employee.id === currentUserId}
                      onClick={() => onAction({ kind: 'status', employee })}
                    >
                      {employee.banned ? '启用' : '停用'}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!data.users.length && (
              <TableRow>
                <TableCell colSpan={6} className='h-24 text-center'>
                  暂无符合条件的员工
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className='mt-4 flex items-center justify-between gap-3'>
        <p className='text-muted-foreground text-sm'>
          共 {data.total} 人 · 第 {page} 页
        </p>
        <div className='flex gap-2'>
          <Button variant='outline' disabled={page <= 1} onClick={() => onPage(page - 1)}>
            上一页
          </Button>
          <Button
            variant='outline'
            disabled={page * 20 >= data.total}
            onClick={() => onPage(page + 1)}
          >
            下一页
          </Button>
        </div>
      </div>
    </>
  );
}
function EmployeeDialog({
  action,
  currentUserId,
  onDone
}: {
  action: Action;
  currentUserId: string;
  onDone: () => void;
}) {
  const employee = 'employee' in action ? action.employee : undefined;
  const queryClient = useQueryClient();
  const [error, setError] = useState('');
  const create = useMutation(employeeMutations.create());
  const update = useMutation(employeeMutations.update());
  const schema = z
    .object({
      name: z.string().trim().min(1, '请输入姓名').max(80),
      username: z
        .string()
        .trim()
        .min(2, '至少 2 位')
        .max(40)
        .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/, '仅支持字母、数字、点、下划线及短横线'),
      role: z.enum(['admin', 'user']),
      password: z.string()
    })
    .superRefine((v, ctx) => {
      if (
        ['create', 'reset'].includes(action.kind) &&
        (v.password.length < 12 || v.password.length > 128)
      )
        ctx.addIssue({ code: 'custom', path: ['password'], message: '密码需为 12–128 位' });
    });
  const form = useAppForm({
    defaultValues: {
      name: employee?.name || '',
      username: employee?.username || '',
      role: employee?.role || ('user' as 'user' | 'admin'),
      password: ''
    },
    validators: { onSubmit: action.kind === 'status' ? undefined : schema },
    onSubmit: async ({ value }) => {
      setError('');
      try {
        if (action.kind === 'create') await create.mutateAsync(value);
        else if (action.kind === 'edit')
          await update.mutateAsync({
            id: action.employee.id,
            value: {
              action: 'update',
              values: { name: value.name, username: value.username, role: value.role }
            }
          });
        else if (action.kind === 'reset')
          await update.mutateAsync({
            id: action.employee.id,
            value: { action: 'reset-password', password: value.password }
          });
        else
          await update.mutateAsync({
            id: action.employee.id,
            value: { action: 'set-enabled', enabled: action.employee.banned }
          });
        toast.success('操作成功');
        if (action.kind === 'edit' && action.employee.id === currentUserId) {
          window.location.assign('/auth/sign-in');
          return;
        }
        onDone();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '操作失败');
      } finally {
        void queryClient.invalidateQueries({ queryKey: employeeQueries.all() });
      }
    }
  });
  const title = {
    create: '创建员工',
    edit: '编辑员工',
    reset: '重置密码',
    status: employee?.banned ? '启用员工' : '停用员工'
  }[action.kind];
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {action.kind === 'create'
            ? '分配用户名或工号及初始密码，无需邮箱或手机号。'
            : `${employee?.name} · ${employee?.username}`}
        </DialogDescription>
      </DialogHeader>
      <form
        className='space-y-4'
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        {['create', 'edit'].includes(action.kind) && (
          <>
            <form.AppField name='name' children={(f) => <f.TextField label='姓名' required />} />
            <form.AppField
              name='username'
              children={(f) => <f.TextField label='用户名或工号' autoComplete='off' required />}
            />
            <form.AppField
              name='role'
              children={(f) => (
                <f.SelectField
                  label='角色'
                  options={[
                    { value: 'admin', label: '管理员' },
                    { value: 'user', label: '普通员工', disabled: employee?.id === currentUserId }
                  ]}
                  required
                />
              )}
            />
          </>
        )}
        {['create', 'reset'].includes(action.kind) && (
          <form.AppField
            name='password'
            children={(f) => (
              <f.TextField
                label={action.kind === 'create' ? '初始密码' : '临时新密码'}
                description='12–128 位。员工下一次登录必须修改密码。'
                type='password'
                autoComplete='new-password'
                required
              />
            )}
          />
        )}
        {action.kind === 'status' && (
          <p className='text-sm'>
            {employee?.banned
              ? '确认重新启用此账号？原有会话不会恢复，员工需要重新登录。'
              : '确认停用此账号？现有会话将立即失效，员工将无法登录。'}
          </p>
        )}
        {action.kind === 'edit' && (
          <p className='text-muted-foreground text-sm'>修改后该员工需重新登录。</p>
        )}
        {error && (
          <p role='alert' className='text-destructive text-sm'>
            {error}
          </p>
        )}
        <div className='flex justify-end gap-2'>
          <Button variant='outline' type='button' onClick={onDone}>
            取消
          </Button>
          <form.AppForm>
            <form.SubmitButton>确认</form.SubmitButton>
          </form.AppForm>
        </div>
      </form>
    </>
  );
}
