'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Icons } from '@/components/icons';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { useAppForm } from '@/lib/form';
import {
  TAKEN_USERNAMES,
  defaultProfile,
  profileSchema,
  saveSettings
} from '../utils/settings-data';
import { SettingsFormActions } from './settings-form-actions';
import { SettingsSection } from './settings-section';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || '?'
  );
}

export function ProfileSettings() {
  const form = useAppForm({
    defaultValues: defaultProfile,
    validators: { onSubmit: profileSchema },
    onSubmit: async ({ value, formApi }) => {
      const saved = await saveSettings(value);
      formApi.reset(saved);
      toast.success('个人资料已更新');
    }
  });

  return (
    <SettingsSection title='个人资料' description='其他人将看到以下个人资料。'>
      <form.Subscribe selector={(state) => state.values.name}>
        {(name) => <AvatarPicker name={name} />}
      </form.Subscribe>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.AppField
            name='name'
            children={(field) => <field.TextField label='名称' required autoComplete='name' />}
          />
          <form.AppField
            name='username'
            validators={{
              onChangeAsyncDebounceMs: 400,
              onChangeAsync: async ({ value }) => {
                await new Promise((resolve) => setTimeout(resolve, 300));
                return TAKEN_USERNAMES.includes(value.trim().toLowerCase())
                  ? { message: '该用户名已被占用。' }
                  : undefined;
              }
            }}
            children={(field) => (
              <field.TextField
                label='用户名'
                required
                autoComplete='username'
                description={`公开显示的用户名。输入“${TAKEN_USERNAMES[0]}”可查看用户名占用提示。`}
              />
            )}
          />
          <form.AppField
            name='email'
            children={(field) => (
              <field.TextField
                label='邮箱'
                type='email'
                required
                autoComplete='email'
                description='用于此演示表单的账号通知，不会公开显示。'
              />
            )}
          />
          <form.AppField
            name='bio'
            children={(field) => (
              <field.TextareaField
                label='个人简介'
                maxLength={160}
                showCount
                placeholder='简单介绍一下自己'
              />
            )}
          />
          <form.AppField
            name='website'
            children={(field) => (
              <field.TextField label='网站' type='url' autoComplete='url' placeholder='https://' />
            )}
          />
          <form.AppForm>
            <SettingsFormActions label='更新资料' />
          </form.AppForm>
        </FieldGroup>
      </form>
    </SettingsSection>
  );
}

/** Local preview only: the picked image never leaves the browser in this demo. */
function AvatarPicker({ name }: { name: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  return (
    <div className='flex items-center gap-4'>
      <Avatar className='size-16'>
        {preview && <AvatarImage src={preview} alt='' />}
        <AvatarFallback className='text-lg'>{initials(name)}</AvatarFallback>
      </Avatar>
      <div className='flex flex-col gap-2'>
        <div className='flex flex-wrap gap-2'>
          <Button type='button' variant='outline' size='sm' onClick={() => input.current?.click()}>
            <Icons.upload />
            上传头像
          </Button>
          {preview && (
            <Button type='button' variant='ghost' size='sm' onClick={() => setPreview(null)}>
              移除
            </Button>
          )}
        </div>
        <p className='text-muted-foreground text-xs'>支持 PNG 或 JPG，最大 2 MB。</p>
      </div>
      <input
        ref={input}
        type='file'
        accept='image/png,image/jpeg'
        className='sr-only'
        tabIndex={-1}
        aria-label='上传头像'
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (file.size > MAX_AVATAR_BYTES) {
            toast.error('图片大小超过 2 MB。');
            return;
          }
          setPreview(URL.createObjectURL(file));
          toast.success('头像已更新');
        }}
      />
    </div>
  );
}
