'use client';
import { AIModelIcon } from '@/components/icons';
import { channelName, type ModelPerformanceRow } from '../api/model-performance';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import styles from './brand-dashboard.module.css';
export function ModelPerformanceChart({
  rows,
  onSelect
}: {
  rows: ModelPerformanceRow[];
  onSelect: (id: string) => void;
}) {
  return (
    <>
      {!rows.length && (
        <p className={styles.modelRule}>尚未选择展示模型，请在详情的展示设置中选择。</p>
      )}
      <div className={styles.modelChartViewport} role='group' aria-label='各模型品牌提及率柱状图'>
        <div
          className={styles.modelChart}
          style={{ minWidth: Math.max(320, rows.length * 66 + 30) }}
        >
          <div className={styles.modelScale} aria-hidden='true'>
            {[100, 75, 50, 25, 0].map((v) => (
              <span key={v} style={{ top: `${100 - v}%` }}>
                {v}%
              </span>
            ))}
          </div>
          <div
            className={styles.modelColumns}
            style={{ gridTemplateColumns: `repeat(${Math.max(rows.length, 1)}, minmax(0, 1fr))` }}
          >
            <div className={styles.modelGrid} aria-hidden='true'>
              {[0, 25, 50, 75, 100].map((v) => (
                <span key={v} style={{ top: `${v}%` }} />
              ))}
            </div>
            {rows.map((row) => {
              const name = row.name;
              const state =
                row.status === 'incomplete'
                  ? '分析待完成'
                  : row.status === 'failed'
                    ? '采集失败'
                    : row.status === 'non_core'
                      ? '非自然样本'
                      : '未测试';
              const label = row.mentionRate === null ? state : `${row.mentionRate.toFixed(1)}%`;
              return (
                <Tooltip key={row.id}>
                  <TooltipTrigger
                    render={
                      <button
                        type='button'
                        className={styles.modelColumn}
                        data-model-id={row.id}
                        data-mention-rate={row.mentionRate ?? 'unknown'}
                        aria-label={`${row.name} · 品牌提及率 ${label}${row.validSamples ? ` · ${row.mentions}/${row.validSamples} 份有效回答` : ''}`}
                        aria-disabled={!row.sampleIds.length}
                        onClick={() => {
                          if (row.sampleIds.length) onSelect(row.id);
                        }}
                      />
                    }
                  >
                    <span className={styles.modelPlot}>
                      {row.mentionRate === null ? (
                        <span className={styles.modelMissing}>
                          <span>—</span>
                          {state}
                        </span>
                      ) : (
                        <>
                          <strong
                            className={styles.modelRate}
                            style={{ bottom: `calc(${row.mentionRate}% + 6px)` }}
                          >
                            {label}
                          </strong>
                          {row.mentionRate > 0 ? (
                            <span
                              className={styles.modelBar}
                              style={{ height: `${row.mentionRate}%` }}
                            />
                          ) : (
                            <span className={styles.modelZero} />
                          )}
                        </>
                      )}
                    </span>
                    <span className={styles.modelCaption}>
                      <span className={styles.modelLogo}>
                        <AIModelIcon model={row.iconModel} size={24} />
                      </span>
                      <span>{name}</span>
                      {row.channel === 'tabbit' && <small>Tabbit</small>}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent className={styles.modelTooltip}>
                    <strong>{row.name}</strong>
                    <p>实际模型：{row.version ?? '具体版本未提供'}</p>
                    <p>
                      厂商：{row.provider} · 渠道：{channelName(row.channel)}
                    </p>
                    <p>最近监测：{row.latest ?? '暂无'}</p>
                    <p>
                      命中 {row.mentions} / {row.validSamples} 份有效样本
                    </p>
                    <p>
                      {row.mentionRate === null
                        ? `${state}，不绘制为0%`
                        : `品牌提及率 ${label} · ${row.mentions} / ${row.validSamples} 份有效回答`}
                    </p>
                    <p>
                      {row.sampleIds.length ? '点击查看监测回答及证据' : '当前筛选范围没有相关样本'}
                    </p>
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </div>
      </div>
      <p className={styles.modelRule}>
        判断标准：提及品牌的有效回答 ÷ 该模型有效回答；未测试不等于0%。
      </p>
    </>
  );
}
