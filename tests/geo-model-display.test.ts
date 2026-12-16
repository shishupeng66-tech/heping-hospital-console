import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { AI_MODELS, resolveAIModel } from '../src/lib/ai-models/registry.ts';
import {
  modelPerformance,
  displayedModels,
  orderedModels,
  readModelPreference,
  modelPreferenceKey
} from '../src/features/brand-influence/api/model-performance.ts';
import { aggregateBrand } from '../src/features/brand-influence/api/aggregate.ts';
import { parseDataset } from '../src/lib/brand-influence/parse.ts';
import { targets } from '../src/lib/brand-influence/config.ts';
import type { Sample, BrandDataset } from '../src/features/brand-influence/api/types.ts';
function sample(id: string, platform = 'deepseek', text = '普通回答', valid = true): Sample {
  const result = parseDataset([
    {
      name: id,
      value: {
        data: {
          ent: {
            monitor_date: '2026-12-12',
            raw_result: {
              platform,
              query: targets[0].question,
              success: valid,
              rawContent: text,
              references: []
            }
          }
        }
      }
    }
  ]);
  return { ...result.samples[0], id };
}
function dataset(samples: Sample[]): BrandDataset {
  return {
    version: 1,
    importedAt: '',
    fingerprint: '',
    targets: [...targets],
    platforms: [...new Set(samples.map((s) => s.platform))].map((id) => ({ id, name: id })),
    samples,
    limitations: []
  };
}
function tabbit(id: string, version: string, text = '和平眼科', provider = 'DeepSeek'): Sample {
  return {
    ...sample(id, 'deepseek', text),
    platform: `tabbit-${id}`,
    geo: {
      taskId: id,
      channel: 'tabbit',
      model: version,
      provider,
      monitoredAt: '2026-12-12T10:00:00+08:00',
      questionCategory: 'natural_hospital',
      formatVersion: 'geo-import/1',
      analysisRuleVersion: 'test',
      analysisStatus: 'complete',
      answerHash: '',
      explicitlyRecommended: null,
      inlineSourceStatus: 'not_provided',
      searchSourceStatus: 'not_provided',
      detectedAnswerOccurrences: { hospital: 1, professor: 0 }
    }
  };
}
test('12个注册模型均有本地合法图标，未知型号安全回退，混元不匹配元宝', () => {
  assert.equal(AI_MODELS.length, 12);
  for (const model of AI_MODELS) {
    assert(existsSync(`public/model-icons/${model.icon}.svg`));
    if (model.color) assert(existsSync(`public/model-icons/${model.icon}-color.svg`));
  }
  assert.equal(resolveAIModel('Hy4')?.id, 'hunyuan');
  assert.equal(resolveAIModel('yuanbao')?.id, 'yuanbao');
  assert.equal(resolveAIModel('Tencent'), undefined);
  assert.equal(resolveAIModel('new-experimental-model'), undefined);
});
test('同系列不同版本、不同渠道独立分母，历史六平台保留', () => {
  const samples = [
    sample('legacy'),
    tabbit('v1-hit', 'DeepSeek-V4.1-Flash'),
    tabbit('v1-miss', 'DeepSeek-V4.1-Flash', '普通回答'),
    tabbit('v2', 'DeepSeek-V4.2')
  ];
  const data = dataset(samples),
    rows = modelPerformance(data, samples, 'hospital');
  const deepseek = rows.filter((row) => row.family === 'deepseek');
  assert.equal(deepseek.length, 3);
  assert.equal(deepseek.find((row) => row.version === null)?.mentionRate, 0);
  assert.equal(deepseek.find((row) => row.version === 'DeepSeek-V4.1-Flash')?.mentionRate, 50);
  assert.equal(deepseek.find((row) => row.version === 'DeepSeek-V4.2')?.mentionRate, 100);
});
test('真实0%、未测试、采集失败及非自然样本分别展示', () => {
  const direct = tabbit('direct', 'DeepSeek-Direct');
  direct.geo!.questionCategory = 'direct_evaluation';
  const samples = [sample('zero'), sample('failed', 'doubao', '', false), direct];
  const rows = modelPerformance(dataset(samples), samples, 'hospital');
  assert.equal(rows.find((r) => r.channel === 'native:deepseek')?.mentionRate, 0);
  assert.equal(rows.find((r) => r.family === 'doubao')?.status, 'failed');
  assert.equal(rows.find((r) => r.family === 'claude')?.status, 'untested');
  assert.equal(rows.find((r) => r.version === 'DeepSeek-Direct')?.status, 'non_core');
  assert(rows.filter((r) => r.status !== 'ready').every((r) => r.mentionRate === null));
});
test('新模型、未知模型进入完整选项，筛选无样本时身份不丢失', () => {
  const s = tabbit('new', 'Future-X1', '和平眼科', 'Future vendor');
  const data = dataset([s]);
  const rows = modelPerformance(data, [s], 'hospital');
  assert.equal(rows[0].name, 'Future-X1');
  assert.equal(rows[0].iconModel, 'unknown');
  assert.equal(rows[0].mentionRate, 100);
  assert.equal(modelPerformance(data, [], 'hospital')[0].status, 'untested');
  assert.equal(rows.length, 13);
});
test('选择、重新排序、序列化刷新、空选及恢复默认不改变全局统计', () => {
  const data = dataset([sample('one', 'deepseek', '和平眼科')]);
  const rows = modelPerformance(data, data.samples, 'hospital');
  const before = aggregateBrand(data, {
    target: 'hospital',
    start: '2026-12-12',
    end: '2026-12-12',
    platform: 'all'
  });
  const ids = rows.map((r) => r.id).toReversed();
  const preference = readModelPreference(
    JSON.stringify({ version: 1, order: ids, selected: ids.slice(0, 3) })
  );
  assert.deepEqual(
    displayedModels(rows, preference).map((r) => r.id),
    ids.slice(0, 3)
  );
  assert.equal(displayedModels(rows, { version: 1, order: ids, selected: [] }).length, 0);
  assert.equal(displayedModels(rows, null).length, 8);
  const next = modelPerformance(
    dataset([...data.samples, tabbit('new', 'New-X')]),
    data.samples,
    'hospital'
  );
  assert(orderedModels(next, preference).some((r) => r.version === 'New-X'));
  assert.equal(
    before.mentionRate,
    aggregateBrand(data, {
      target: 'hospital',
      start: '2026-12-12',
      end: '2026-12-12',
      platform: 'all'
    }).mentionRate
  );
});
test('用户存储键隔离、坏配置安全回退、最大8个与重复ID清理', () => {
  assert.notEqual(modelPreferenceKey('user-a'), modelPreferenceKey('user-b'));
  for (const input of ['bad', '{}', '{"version":1,"order":[1],"selected":[]}'])
    assert.equal(readModelPreference(input), null);
  const preference = readModelPreference(
    JSON.stringify({
      version: 1,
      order: ['a', 'a'],
      selected: Array.from({ length: 12 }, (_, i) => String(i))
    })
  );
  assert.equal(preference?.selected.length, 8);
  assert.deepEqual(preference?.order, ['a']);
  assert.equal(modelPerformance(dataset([]), [], 'hospital').length, 12);
});
test(
  '真实历史6样本兼容且不修改输入快照',
  { skip: !existsSync('data/brand-influence/normalized.json') },
  () => {
    const data = JSON.parse(
      readFileSync('data/brand-influence/normalized.json', 'utf8')
    ) as BrandDataset;
    const before = JSON.stringify(data);
    const rows = modelPerformance(data, data.samples, 'hospital');
    for (const p of data.platforms) assert(rows.some((r) => r.channel === `native:${p.id}`));
    assert.equal(JSON.stringify(data), before);
  }
);

test('监测时间按实际时刻排序；已完成采集但分析失败不得误报采集失败', () => {
  const first = tabbit('first', 'DeepSeek-Test');
  first.geo!.monitoredAt = '2026-12-12T10:00:00+08:00';
  const later = tabbit('later', 'DeepSeek-Test');
  later.geo!.monitoredAt = '2026-12-12T03:00:00Z';
  const samples = [first, later];
  assert.equal(
    modelPerformance(dataset(samples), samples, 'hospital')[0].latest,
    later.geo!.monitoredAt
  );
  const pending = tabbit('pending', 'DeepSeek-Test');
  pending.valid = false;
  pending.geo!.analysisStatus = 'failed';
  pending.geo!.collectionStatus = 'complete';
  const row = modelPerformance(dataset([pending]), [pending], 'hospital')[0];
  assert.equal(row.status, 'incomplete');
  assert.equal(row.mentionRate, null);
});
