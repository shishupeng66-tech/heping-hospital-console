'use client';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Calendar as BaseCalendar } from '@/components/ui/calendar';
import type { ComponentProps } from 'react';
export function Calendar(props: ComponentProps<typeof BaseCalendar>) {
  return (
    <BaseCalendar
      locale={zhCN}
      labels={{
        labelNext: () => '下个月',
        labelPrevious: () => '上个月',
        labelMonthDropdown: () => '选择月份',
        labelYearDropdown: () => '选择年份',
        labelDayButton: (date) => format(date, 'yyyy年M月d日 EEEE', { locale: zhCN })
      }}
      {...props}
    />
  );
}
