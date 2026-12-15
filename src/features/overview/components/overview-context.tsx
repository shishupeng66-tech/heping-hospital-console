'use client';
import { createContext, useContext, useState } from 'react';
import type { OverviewData, Range } from '../api/types';
const OverviewContext = createContext<{
  data: OverviewData;
  range: Range;
  setRange: (range: Range) => void;
} | null>(null);
export function OverviewProvider({
  data,
  children
}: {
  data: OverviewData;
  children: React.ReactNode;
}) {
  const [range, setRange] = useState<Range>('12m');
  return (
    <OverviewContext.Provider value={{ data, range, setRange }}>
      {children}
    </OverviewContext.Provider>
  );
}
export function useOverview() {
  const context = useContext(OverviewContext);
  if (!context) throw new Error('总览数据上下文缺失');
  return { ...context, period: context.data.periods[context.range] };
}
