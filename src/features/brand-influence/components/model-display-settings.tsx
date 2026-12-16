'use client';
import { useCallback, useState, useSyncExternalStore } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { authClient } from '@/lib/auth-client';
import { AIModelIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Icons } from '@/components/icons';
import {
  channelName,
  displayedModels,
  modelPreferenceKey,
  orderedModels,
  readModelPreference,
  type ModelDisplayPreference,
  type ModelPerformanceRow
} from '../api/model-performance';
import styles from './brand-dashboard.module.css';
const preferenceEvent = 'geo-model-preference-change';
function subscribePreference(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(preferenceEvent, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(preferenceEvent, callback);
  };
}
const serverPreference = () => null;
export function useModelDisplay(rows: ModelPerformanceRow[]) {
  const { data: session } = authClient.useSession();
  const key = session?.user.id ? modelPreferenceKey(session.user.id) : null;
  const [memory, setMemory] = useState<{
    key: string;
    preference: ModelDisplayPreference | null;
  } | null>(null);
  const [error, setError] = useState('');
  const getSnapshot = useCallback(() => {
    try {
      return key ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }, [key]);
  const raw = useSyncExternalStore(subscribePreference, getSnapshot, serverPreference);
  const preference = memory?.key === key ? memory.preference : readModelPreference(raw);
  const ordered = orderedModels(rows, preference);
  const displayed = displayedModels(rows, preference);
  function save(next: ModelDisplayPreference | null) {
    if (!key) return;
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      setMemory(null);
      window.dispatchEvent(new Event(preferenceEvent));
      setError('');
    } catch {
      setMemory({ key, preference: next });
      setError('浏览器未允许本地保存，本次设置仅在当前页面生效。');
    }
  }
  return {
    ordered,
    displayed,
    error,
    ready: !!key,
    reset: () => save(null),
    toggle: (id: string) => {
      const selected = displayed.map((row) => row.id);
      const next = selected.includes(id)
        ? selected.filter((value) => value !== id)
        : [...selected, id];
      if (next.length <= 8)
        save({ version: 1, order: ordered.map((row) => row.id), selected: next });
    },
    move: (from: number, to: number) => {
      if (to < 0 || to >= ordered.length) return;
      save({
        version: 1,
        order: arrayMove(
          ordered.map((row) => row.id),
          from,
          to
        ),
        selected: displayed.map((row) => row.id)
      });
    }
  };
}
type Display = ReturnType<typeof useModelDisplay>;
const stateNames = {
  ready: '有效样本',
  untested: '未测试',
  failed: '采集失败',
  incomplete: '分析未完成或归属未知',
  non_core: '非自然推荐样本'
};
function SortableModel({
  row,
  selected,
  disabled,
  onToggle,
  onUp,
  onDown,
  first,
  last,
  onSelect
}: {
  row: ModelPerformanceRow;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
  onUp: () => void;
  onDown: () => void;
  first: boolean;
  last: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: row.id
  });
  return (
    <div
      ref={setNodeRef}
      className={styles.modelSettingRow}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 2 : undefined,
        position: 'relative'
      }}
    >
      <button
        type='button'
        {...attributes}
        {...listeners}
        className={styles.modelDrag}
        aria-label={`拖动排序 ${row.name} ${row.version ?? ''} ${channelName(row.channel)}`}
      >
        <Icons.dots size={16} />
      </button>
      <input
        type='checkbox'
        aria-label={`展示 ${row.name} ${row.version ?? ''} ${channelName(row.channel)}`}
        checked={selected}
        disabled={disabled}
        onChange={onToggle}
      />
      <AIModelIcon model={row.iconModel} size={24} />
      <button
        type='button'
        className={styles.modelSettingInfo}
        onClick={onSelect}
        disabled={!row.sampleIds.length}
      >
        <strong>{row.name}</strong>
        <small>
          {row.version ?? '具体版本未提供'} · {channelName(row.channel)}
        </small>
        <small>
          {row.provider} ·{' '}
          {row.mentionRate === null
            ? stateNames[row.status]
            : `${row.mentionRate.toFixed(1)}% · 命中 ${row.mentions} / ${row.validSamples} 份有效样本`}{' '}
          · 最近监测：{row.latest ?? '暂无'}
        </small>
      </button>
      <div className={styles.modelOrderButtons}>
        <Button
          size='sm'
          variant='ghost'
          disabled={first}
          aria-label={`上移 ${row.name}`}
          onClick={onUp}
        >
          ↑
        </Button>
        <Button
          size='sm'
          variant='ghost'
          disabled={last}
          aria-label={`下移 ${row.name}`}
          onClick={onDown}
        >
          ↓
        </Button>
      </div>
    </div>
  );
}
export function ModelDisplaySettings({
  display,
  onSelect
}: {
  display: Display;
  onSelect: (row: ModelPerformanceRow) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  function onDragEnd(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return;
    display.move(
      display.ordered.findIndex((row) => row.id === event.active.id),
      display.ordered.findIndex((row) => row.id === event.over!.id)
    );
  }
  return (
    <div className={styles.modelSettings}>
      <div className={styles.modelSettingsHeader}>
        <strong>展示设置</strong>
        <Button size='sm' variant='outline' disabled={!display.ready} onClick={display.reset}>
          恢复默认
        </Button>
      </div>
      <p className={styles.notice}>
        主图已选 {display.displayed.length} / 8
        个；拖动左侧手柄调整顺序，也可用上下按钮。此处展示全部模型及不同版本、渠道，点击有样本的模型查看原文。设置仅影响本图表，按当前用户保存在本浏览器。
      </p>
      {display.error && <p role='status'>{display.error}</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext
          items={display.ordered.map((row) => row.id)}
          strategy={verticalListSortingStrategy}
        >
          {display.ordered.map((row, index) => {
            const selected = display.displayed.some((item) => item.id === row.id);
            return (
              <SortableModel
                key={row.id}
                row={row}
                selected={selected}
                disabled={!display.ready || (!selected && display.displayed.length >= 8)}
                onToggle={() => display.toggle(row.id)}
                onUp={() => display.move(index, index - 1)}
                onDown={() => display.move(index, index + 1)}
                first={index === 0}
                last={index === display.ordered.length - 1}
                onSelect={() => onSelect(row)}
              />
            );
          })}
        </SortableContext>
      </DndContext>
    </div>
  );
}
