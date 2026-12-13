'use client';

import type { ComponentType, CSSProperties, ReactElement, ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import skin from './dashboard-visuals.module.css';

/**
 * Shared building blocks for business dashboards.
 *
 * Rules encoded here (see docs/dashboard-design-system.md):
 * - Ordinary emphasis follows the theme through --dashboard-accent /
 *   --dashboard-accent-text, never a raw --chart-* value: chart colours are
 *   data series identity and are not legible as small text in every theme.
 * - Business meaning (review sentiment, processing status) uses the global
 *   sentiment/status tokens, which never follow the theme palette.
 * - Sizes come from the --dashboard-* tokens, so all ten themes keep the same
 *   density. Column counts and order stay owned by each feature.
 *
 * Existing dashboards are not refactored onto these components in phase 1;
 * they are for new blocks and later, explicitly approved steps.
 */

/** Fixed business meanings. `sentiment-*` is what was said, `status-*` is what we did. */
export type BusinessTone = 'success' | 'warning' | 'error' | 'positive' | 'neutral' | 'negative';

const toneClass: Record<BusinessTone, string> = {
  success: skin.statusSuccess,
  warning: skin.statusWarning,
  error: skin.statusError,
  positive: skin.sentimentPositive,
  neutral: skin.sentimentNeutral,
  negative: skin.sentimentNegative
};

export interface ToneTextProps {
  tone: BusinessTone;
  children: ReactNode;
  className?: string;
}

/** Text whose colour carries a business meaning; pair it with a label or icon. */
export function ToneText({ tone, children, className }: ToneTextProps): ReactElement {
  return <span className={cn(toneClass[tone], className)}>{children}</span>;
}

export interface DashboardPageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}

export function DashboardPageHeader({
  title,
  description,
  actions,
  className
}: DashboardPageHeaderProps): ReactElement {
  return (
    <div className={cn(skin.pageHeader, className)}>
      <div>
        <h1 className={skin.pageTitle}>{title}</h1>
        {description && <p className={skin.pageDescription}>{description}</p>}
      </div>
      {actions && <div className={skin.pageActions}>{actions}</div>}
    </div>
  );
}

export interface DashboardGridProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/** Grid container; the feature owns the column template through className/style. */
export function DashboardGrid({ children, className, style }: DashboardGridProps): ReactElement {
  return (
    <div className={cn(skin.grid, className)} style={style}>
      {children}
    </div>
  );
}

export interface MetricCardProps {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  /** Extra control beside the icon (for example a tooltip trigger); it stays outside the card button. */
  hint?: ReactNode;
  /** Accessible name of the card button when the card drills down. */
  actionLabel?: string;
  onClick?: () => void;
  className?: string;
}

/** One core number with its label and an optional note. */
export function MetricCard({
  label,
  value,
  note,
  icon: Icon,
  hint,
  actionLabel,
  onClick,
  className
}: MetricCardProps): ReactElement {
  const body = (
    <>
      <span className={skin.metricValue} data-slot='dashboard-metric-value'>
        {value}
      </span>
      {note && <span className={skin.metricNote}>{note}</span>}
    </>
  );
  return (
    <Card className={cn(skin.metric, skin.metricCard, className)}>
      <span className={cn(skin.metricLabel, 'w-full justify-between')}>
        {label}
        <span className='flex items-center gap-1'>
          {hint}
          {Icon && <Icon className={cn(skin.metricIcon, 'size-4')} />}
        </span>
      </span>
      {onClick ? (
        <button
          type='button'
          className={skin.metricAction}
          aria-label={actionLabel}
          onClick={onClick}
        >
          {body}
        </button>
      ) : (
        <div className={skin.metricAction}>{body}</div>
      )}
    </Card>
  );
}

export interface ChartCardProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Ordinary chart card: title row plus chart content. */
export function ChartCard({
  title,
  description,
  actions,
  children,
  className
}: ChartCardProps): ReactElement {
  return (
    <Card className={cn(skin.panel, skin.chartCard, className)}>
      <div className={skin.panelHeader}>
        <div>
          <h2 className={skin.panelTitle}>{title}</h2>
          {description && <p className={skin.panelDescription}>{description}</p>}
        </div>
        {actions && <div className={skin.pageActions}>{actions}</div>}
      </div>
      {children}
    </Card>
  );
}

export interface CompactCardProps {
  label: string;
  value: ReactNode;
  className?: string;
}

/** Compact data card: label plus value, no chart. */
export function CompactCard({ label, value, className }: CompactCardProps): ReactElement {
  return (
    <Card className={cn(skin.panel, skin.compactCard, className)}>
      <span className={skin.compactLabel}>{label}</span>
      <span className={skin.compactValue}>{value}</span>
    </Card>
  );
}

export interface RankingListProps {
  children: ReactNode;
  className?: string;
}

/** Ranking list: order carries the meaning, colour only highlights. */
export function RankingList({ children, className }: RankingListProps): ReactElement {
  return <ol className={cn(skin.ranking, className)}>{children}</ol>;
}

export interface RankingItemProps {
  rank: number | string;
  children: ReactNode;
  value?: ReactNode;
  highlighted?: boolean;
  onClick?: () => void;
  className?: string;
}

export function RankingItem({
  rank,
  children,
  value,
  highlighted,
  onClick,
  className
}: RankingItemProps): ReactElement {
  const content = (
    <>
      <span className={skin.rankingRank}>{rank}</span>
      <span className={skin.rankingBody}>{children}</span>
      {value !== undefined && <span className={skin.rankingValue}>{value}</span>}
    </>
  );
  const cls = cn(skin.rankingItem, highlighted && skin.rankingHighlight, className);
  return (
    <li>
      {onClick ? (
        <button type='button' className={cn(cls, 'w-full')} onClick={onClick}>
          {content}
        </button>
      ) : (
        <div className={cls}>{content}</div>
      )}
    </li>
  );
}

export interface DetailEntryProps {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}

/** Entry that opens a detail view: readable text colour plus an underline. */
export function DetailEntry({ children, onClick, className }: DetailEntryProps): ReactElement {
  if (!onClick) {
    return <span className={cn(skin.detailEntry, className)}>{children}</span>;
  }
  return (
    <button
      type='button'
      className={cn(skin.detailEntry, 'text-left', className)}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
