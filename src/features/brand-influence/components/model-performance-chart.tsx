'use client';
import { Icons } from '@/components/icons';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import type { aggregateBrand } from '../api/aggregate';
import styles from './brand-dashboard.module.css';
type PlatformRow = ReturnType<typeof aggregateBrand>['platformStates'][number];
function brandMark(row: PlatformRow) {
  const name = `${row.id} ${row.name}`.toLowerCase();
  if (/deepseek/.test(name)) return { Icon: Icons.modelDeepSeek, name: 'DeepSeek' };
  if (/doubao|豆包/.test(name)) return { Icon: Icons.modelDoubao, name: '豆包' };
  if (/qianwen|qwen|千问/.test(name)) return { Icon: Icons.modelQwen, name: '千问' };
  if (/chatgpt|openai/.test(name)) return { Icon: Icons.modelOpenAI, name: 'ChatGPT' };
  if (/yuanbao|元宝/.test(name)) return { Icon: Icons.modelYuanbao, name: '腾讯元宝' };
  if (/hunyuan|hy4|混元/.test(name)) return { Icon: Icons.modelHunyuan, name: '混元' };
  if (/xiaohongshu|小红书|点点/.test(name))
    return { Icon: Icons.modelXiaohongshu, name: '小红书点点' };
  return { Icon: Icons.sparkles, name: row.name };
}
export function ModelPerformanceChart({
  rows,
  onSelect
}: {
  rows: PlatformRow[];
  onSelect: (id: string) => void;
}) {
  return (
    <>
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
              const { Icon, name } = brandMark(row);
              const state =
                row.status === 'non_core' ? '非自然样本' : row.samples ? '无有效样本' : '未测试';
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
                        <Icon size={24} />
                      </span>
                      <span>{name}</span>
                      {row.id.startsWith('tabbit-') && <small>Tabbit</small>}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    <strong>{row.name}</strong>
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
