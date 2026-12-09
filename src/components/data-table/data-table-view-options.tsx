'use client';

import { type ReactTable, type RowData, Subscribe } from '@tanstack/react-table';
import { cn } from '@/lib/utils';
import * as React from 'react';

import type { DataTableFeatures } from '@/lib/data-table-features';

import { Button } from '@/components/ui/button';
import { useDirection } from '@/components/ui/direction';
import {
  Faceted,
  FacetedContent,
  FacetedEmpty,
  FacetedGroup,
  FacetedInput,
  FacetedItem,
  FacetedItemIndicator,
  FacetedList,
  FacetedTrigger
} from '@/components/ui/faceted';
import { IconSettings } from '@tabler/icons-react';

interface DataTableViewOptionsProps<TData extends RowData> extends React.ComponentProps<
  typeof FacetedContent
> {
  table: ReactTable<DataTableFeatures, TData, unknown>;
  disabled?: boolean;
}

export function DataTableViewOptions<TData extends RowData>({
  table,
  disabled,
  className,
  ...props
}: DataTableViewOptionsProps<TData>) {
  const dir = useDirection();
  const columns = React.useMemo(
    () =>
      table
        .getAllColumns()
        .filter((column) => typeof column.accessorFn !== 'undefined' && column.getCanHide()),
    [table]
  );

  return (
    <Subscribe source={table.atoms.columnVisibility}>
      {(columnVisibility) => (
        <Faceted
          multiple
          value={columns
            .filter((column) => columnVisibility[column.id] !== false)
            .map((column) => column.id)}
        >
          <FacetedTrigger
            render={
              <Button
                aria-label='选择显示列'
                variant='outline'
                className='ms-auto hidden lg:flex'
                disabled={disabled}
              />
            }
          >
            <IconSettings className='text-muted-foreground' />
            显示列
          </FacetedTrigger>
          <FacetedContent
            aria-label='显示列'
            dir={dir}
            align='center'
            className={cn('w-44', className)}
            {...props}
          >
            <FacetedInput placeholder='搜索列…' />
            <FacetedList>
              <FacetedEmpty>未找到匹配列。</FacetedEmpty>
              <FacetedGroup>
                {columns.map((column) => (
                  <FacetedItem
                    key={column.id}
                    value={column.id}
                    onSelect={() => column.toggleVisibility()}
                  >
                    <span className='truncate'>{column.columnDef.meta?.label ?? column.id}</span>
                    <FacetedItemIndicator />
                  </FacetedItem>
                ))}
              </FacetedGroup>
            </FacetedList>
          </FacetedContent>
        </Faceted>
      )}
    </Subscribe>
  );
}
