'use client';
import { useState } from 'react';
import { useHydrated } from '@/hooks/use-hydrated';
import { z } from 'zod';
import { useAppForm } from '@/lib/form';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
const schema = z
  .object({
    currentPassword: z.string().min(1, '请输入当前密码'),
    newPassword: z.string().min(12, '新密码至少 12 位').max(128),
    confirmPassword: z.string()
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: '两次输入的密码不一致'
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ['newPassword'],
    message: '新密码不能与原密码相同'
  });
export function PasswordForm({ forced = false }: { forced?: boolean }) {
  const hydrated = useHydrated();
  const [error, setError] = useState('');
  const form = useAppForm({
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setError('');
      try {
        const response = await fetch('/api/account/password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentPassword: value.currentPassword,
            newPassword: value.newPassword
          })
        });
        if (!response.ok) {
          setError('修改失败，请检查当前密码及新密码是否符合要求');
          return;
        }
        await authClient.signOut();
        window.location.assign('/auth/sign-in');
      } catch {
        setError('网络异常，请重试');
      }
    }
  });
  return (
    <form
      className='space-y-4'
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <p className='text-muted-foreground text-sm'>
        {forced
          ? '首次登录或密码重置后，必须先设置自己的新密码。'
          : '修改密码后需要重新登录，其他设备的会话将失效。'}
      </p>
      <form.AppField
        name='currentPassword'
        children={(f) => (
          <f.TextField
            disabled={!hydrated}
            label='当前密码'
            type='password'
            autoComplete='current-password'
            required
          />
        )}
      />
      <form.AppField
        name='newPassword'
        children={(f) => (
          <f.TextField
            disabled={!hydrated}
            label='新密码'
            description='12–128 位，请使用独立的长密码。'
            type='password'
            autoComplete='new-password'
            required
          />
        )}
      />
      <form.AppField
        name='confirmPassword'
        children={(f) => (
          <f.TextField
            disabled={!hydrated}
            label='确认新密码'
            type='password'
            autoComplete='new-password'
            required
          />
        )}
      />
      {error && (
        <p role='alert' className='text-destructive text-sm'>
          {error}
        </p>
      )}
      <form.AppForm>
        <form.SubmitButton disabled={!hydrated}>修改密码</form.SubmitButton>
      </form.AppForm>
      {forced && (
        <Button
          type='button'
          variant='ghost'
          onClick={async () => {
            await authClient.signOut();
            window.location.assign('/auth/sign-in');
          }}
        >
          退出登录
        </Button>
      )}
    </form>
  );
}
