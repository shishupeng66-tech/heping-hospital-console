'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAppForm } from '@/lib/form';
import {
  DATE_FORMATS,
  LANGUAGES,
  TIMEZONES,
  accountSchema,
  defaultAccount,
  defaultProfile,
  saveSettings
} from '../utils/settings-data';
import { SettingsFormActions } from './settings-form-actions';
import { SettingsSection } from './settings-section';

export function AccountSettings() {
  const form = useAppForm({
    defaultValues: defaultAccount,
    validators: { onSubmit: accountSchema },
    onSubmit: async ({ value, formApi }) => {
      const saved = await saveSettings(value);
      formApi.reset(saved);
      toast.success('账号偏好已保存');
    }
  });

  return (
    <div className='flex flex-col gap-10'>
      <SettingsSection title='账号' description='设置语言、地区及日期显示格式。'>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
        >
          <FieldGroup>
            <form.AppField
              name='language'
              children={(field) => (
                <field.SelectField
                  label='语言'
                  description='界面使用的语言。'
                  options={LANGUAGES}
                />
              )}
            />
            <form.AppField
              name='timezone'
              children={(field) => (
                <field.ComboboxField
                  label='时区'
                  description='用于时间显示、报告和定时邮件。'
                  options={TIMEZONES}
                  placeholder='请选择时区'
                  searchPlaceholder='搜索时区…'
                  emptyMessage='未找到匹配时区。'
                />
              )}
            />
            <form.AppField
              name='dateFormat'
              children={(field) => (
                <field.RadioGroupField label='日期格式' options={DATE_FORMATS} />
              )}
            />
            <form.AppForm>
              <SettingsFormActions label='保存偏好设置' />
            </form.AppForm>
          </FieldGroup>
        </form>
      </SettingsSection>

      <DangerZone />
    </div>
  );
}

function DangerZone() {
  return (
    <section className='border-destructive/30 flex flex-col gap-4 rounded-xl border p-4 sm:p-6'>
      <div className='flex flex-col gap-1'>
        <h3 className='text-destructive font-medium'>敏感操作</h3>
        <p className='text-muted-foreground text-sm'>这些操作无法撤销，如有需要请先备份数据。</p>
      </div>
      <div className='flex flex-wrap gap-2'>
        <Button
          variant='outline'
          onClick={() => toast.success('演示：已模拟提交导出请求，不会实际发送邮件。')}
        >
          导出数据
        </Button>
        <DeleteAccountDialog />
      </div>
    </section>
  );
}

/** Asks for the username before enabling delete, like GitHub and Vercel do. */
function DeleteAccountDialog() {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const confirmValue = defaultProfile.username;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setConfirmText('');
      }}
    >
      <AlertDialogTrigger render={<Button variant='destructive' />}>删除账号</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>确认删除账号？</AlertDialogTitle>
          <AlertDialogDescription>
            这将删除个人资料、工作区及其全部数据，且无法撤销。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className='flex flex-col gap-2'>
          <Label htmlFor='delete-confirm' className='font-normal'>
            输入 <span className='font-mono font-medium'>{confirmValue}</span> 以确认
          </Label>
          <Input
            id='delete-confirm'
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            autoComplete='off'
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <Button
            variant='destructive'
            disabled={confirmText !== confirmValue}
            onClick={() => {
              setOpen(false);
              setConfirmText('');
              toast.info('此处仅为演示，你的账号并未删除。');
            }}
          >
            删除账号
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
