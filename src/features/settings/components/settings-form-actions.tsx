'use client';

import { SubmitButton } from '@/components/forms/submit-button';
import { Button } from '@/components/ui/button';
import { useFormContext } from '@/lib/form-context';

/** Save + discard for a settings form. Render inside `form.AppForm`. */
export function SettingsFormActions({ label = '保存修改' }: { label?: string }) {
  const form = useFormContext();

  return (
    <form.Subscribe selector={(state) => state.isDirty}>
      {(isDirty) => (
        <div className='flex flex-wrap items-center gap-2'>
          <SubmitButton disabled={!isDirty}>{label}</SubmitButton>
          {isDirty && (
            <Button type='button' variant='ghost' onClick={() => form.reset()}>
              放弃修改
            </Button>
          )}
        </div>
      )}
    </form.Subscribe>
  );
}
