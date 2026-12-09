'use client';
import { useState } from 'react';
import { useHydrated } from '@/hooks/use-hydrated';
import { z } from 'zod';
import { useAppForm } from '@/lib/form';
import { authClient } from '@/lib/auth-client';
const schema = z.object({
  username: z.string().min(1, '请输入用户名或工号'),
  password: z.string().min(1, '请输入密码')
});
export function LoginForm() {
  const hydrated = useHydrated();
  const [error, setError] = useState('');
  const form = useAppForm({
    defaultValues: { username: '', password: '' },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setError('');
      try {
        const result = await authClient.signIn.username({ ...value, rememberMe: false });
        if (result.error) {
          setError(
            result.error.status === 429
              ? '登录尝试过多，请一分钟后重试'
              : '用户名或密码错误，或账号已停用'
          );
          return;
        }
        window.location.assign(
          result.data?.user.mustChangePassword ? '/auth/change-password' : '/dashboard/overview'
        );
      } catch {
        setError('暂时无法登录，请稍后重试');
      }
    }
  });
  return (
    <form
      className='space-y-5'
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField
        name='username'
        children={(field) => (
          <field.TextField
            disabled={!hydrated}
            label='用户名或工号'
            autoComplete='username'
            required
          />
        )}
      />
      <form.AppField
        name='password'
        children={(field) => (
          <field.TextField
            disabled={!hydrated}
            label='密码'
            type='password'
            autoComplete='current-password'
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
        <form.SubmitButton disabled={!hydrated} className='w-full'>
          登录
        </form.SubmitButton>
      </form.AppForm>
      <p className='text-muted-foreground text-sm'>账号由管理员分配。如忘记密码，请联系管理员。</p>
    </form>
  );
}
