'use client';

import { toast } from 'sonner';
import { FieldGroup, FieldLegend, FieldSeparator, FieldSet } from '@/components/ui/field';
import { useAppForm } from '@/lib/form';
import {
  NOTIFY_ABOUT,
  defaultNotifications,
  notificationsSchema,
  saveSettings
} from '../utils/settings-data';
import { SettingsFormActions } from './settings-form-actions';
import { SettingsSection } from './settings-section';

export function NotificationSettings() {
  const form = useAppForm({
    defaultValues: defaultNotifications,
    validators: { onSubmit: notificationsSchema },
    onSubmit: async ({ value, formApi }) => {
      const saved = await saveSettings(value);
      formApi.reset(saved);
      toast.success('通知偏好已保存');
    }
  });

  return (
    <SettingsSection title='通知' description='设置希望接收的通知及接收方式。'>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.AppField
            name='notifyAbout'
            children={(field) => <field.RadioGroupField label='通知范围' options={NOTIFY_ABOUT} />}
          />

          <FieldSeparator />

          <FieldSet>
            <FieldLegend>邮箱</FieldLegend>
            <FieldGroup className='gap-4'>
              <form.AppField
                name='productUpdates'
                children={(field) => (
                  <field.SwitchField label='产品更新' description='新功能、改进与更新日志。' />
                )}
              />
              <form.AppField
                name='weeklyDigest'
                children={(field) => (
                  <field.SwitchField
                    label='每周摘要'
                    description='每周一汇总收入、新用户与待办任务。'
                  />
                )}
              />
              <form.AppField
                name='securityAlerts'
                children={(field) => (
                  <field.SwitchField
                    label='安全提醒'
                    description='新设备登录及密码变更，建议开启。'
                  />
                )}
              />
            </FieldGroup>
          </FieldSet>

          <FieldSet>
            <FieldLegend>应用内通知</FieldLegend>
            <FieldGroup className='gap-4'>
              <form.AppField
                name='mentions'
                children={(field) => (
                  <field.SwitchField
                    label='提及我的'
                    description='有人在评论或消息中 @提及你时通知。'
                  />
                )}
              />
              <form.AppField
                name='comments'
                children={(field) => (
                  <field.SwitchField
                    label='评论'
                    description='你关注的任务或产品收到回复时通知。'
                  />
                )}
              />
              <form.AppField
                name='taskUpdates'
                children={(field) => (
                  <field.SwitchField
                    label='任务更新'
                    description='你负责的看板任务状态改变时通知。'
                  />
                )}
              />
            </FieldGroup>
          </FieldSet>

          <form.AppForm>
            <SettingsFormActions label='保存偏好设置' />
          </form.AppForm>
        </FieldGroup>
      </form>
    </SettingsSection>
  );
}
