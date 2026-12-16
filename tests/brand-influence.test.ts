import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import {
  parseDataset,
  parseSample,
  cleanAnswer,
  detect,
  safeUrl
} from '../src/lib/brand-influence/parse.ts';
import { targets } from '../src/lib/brand-influence/config.ts';
import { aggregateBrand } from '../src/features/brand-influence/api/aggregate.ts';
const path = 'data/brand-influence/raw';
const available = existsSync(path);
const data = available
  ? parseDataset(
      readdirSync(path)
        .filter((f) => f.endsWith('.json'))
        .map((name) => ({ name, value: JSON.parse(readFileSync(`${path}/${name}`, 'utf8')) }))
    )
  : null;
const filters = {
  target: 'hospital' as const,
  start: '2026-12-12',
  end: '2026-12-12',
  platform: 'all'
};
test('真实六平台规范化与原始信源数量核对', { skip: !available }, () => {
  assert.equal(data!.samples.length, 6);
  assert.equal(data!.samples.filter((s) => s.valid).length, 6);
  assert.equal(
    data!.samples.reduce((n, s) => n + s.sources.length, 0),
    169
  );
  assert.equal(
    data!.samples.reduce((n, s) => n + (s.credits ?? 0), 0),
    36
  );
  const counts = {
    doubao: 24,
    deepseek: 67,
    qianwen: 13,
    chatgpt: 14,
    yuanbao: 38,
    xiaohongshu: 13
  };
  for (const s of data!.samples)
    assert.equal(s.sources.length, counts[s.platform as keyof typeof counts]);
});
test('医院独立分母、人工证据与四维检测不混用', { skip: !available }, () => {
  const s = aggregateBrand(data!, filters);
  assert.equal(s.valid.length, 3);
  assert.equal(s.mentionRate, (2 / 3) * 100);
  assert.equal(s.soloRate, (1 / 3) * 100);
  assert.equal(s.positiveRate, 50);
  assert.equal(s.noEvaluation, 1);
  const d = data!.samples.find((s) => s.platform === 'doubao')!;
  assert.equal(d.analyses.hospital.answer.count, 1);
  assert.equal(d.analyses.hospital.queries.count, 1);
  assert.equal(d.analyses.hospital.process.count, 1);
  assert.equal(d.analyses.hospital.sources.count, 0);
  assert.equal(
    data!.samples.find((s) => s.platform === 'yuanbao')!.analyses.hospital.process.count,
    1
  );
});
test('专家同行提取覆盖全部正文，机构不会混入专家排名', { skip: !available }, () => {
  const s = aggregateBrand(data!, { ...filters, target: 'professor' });
  assert.equal(s.valid.length, 3);
  assert.equal(s.mentionRate, 0);
  assert.equal(s.soloRate, 0);
  assert.equal(s.positiveRate, null);
  assert.equal(s.own.rank, null);
  assert.equal(s.own.share, 0);
  for (const [name, count] of [
    ['周行涛', 3],
    ['孙晓东', 3],
    ['范先群', 2],
    ['钱江', 2],
    ['周激波', 2],
    ['卢奕', 2]
  ] as const)
    assert.equal(s.peers.find((p) => p.name === name)?.mentions, count);
  assert(s.peers.length > 30);
  assert(!s.peers.some((p) => p.name.includes('医院')));
});
test('声量总分母保留所有低频同行，份额求和为100%', { skip: !available }, () => {
  for (const target of ['hospital', 'professor'] as const) {
    const s = aggregateBrand(data!, { ...filters, target });
    assert(Math.abs(s.peers.reduce((n, p) => n + (p.share ?? 0), 0) - 100) < 1e-8);
    assert.equal(
      s.totalVoice,
      s.valid.reduce((n, s) => n + s.peers.length, 0)
    );
  }
});
test('日期与平台筛选真实过滤、无数据不填0样本', { skip: !available }, () => {
  const none = aggregateBrand(data!, { ...filters, end: '2026-12-11' });
  assert.equal(none.mentionRate, null);
  assert.equal(none.valid.length, 0);
  assert.equal(none.own.mentions, 0);
  const single = aggregateBrand(data!, { ...filters, platform: 'deepseek' });
  assert.equal(single.mentionRate, 0);
  assert.equal(single.valid.length, 1);
  assert.equal(single.platformStates.find((p) => p.id === 'chatgpt')?.status, 'untested');
});
test('缺失状态与特殊组件安全处理，不虚构引用映射', { skip: !available }, () => {
  const q = data!.samples.find((s) => s.platform === 'qianwen')!;
  assert(q.sources.every((r) => r.cited === null && r.snippet === null));
  assert.equal(q.rounds.length, 0);
  const c = data!.samples.find((s) => s.platform === 'chatgpt')!;
  assert(!c.answer.includes('images.openai'));
  assert(!c.answer.includes('Use two fingers'));
  assert.equal(c.sources.filter((r) => r.kind === 'map').length, 3);
  const x = data!.samples.find((s) => s.platform === 'xiaohongshu')!;
  assert(!x.answer.includes('dqa:quote'));
  assert.equal(x.shareLink, null);
  assert.equal(x.rounds[0].queries.length, 2);
});
test('纯规则匹配允许完整称呼，重复出现保留次数，明显错误词排除', () => {
  assert.equal(
    detect('上海和平眼科医院、上海大学附属上海和平眼科医院、和平眼科', targets[0]).count,
    3
  );
  assert.equal(detect('郭海科教授、郭海科主任、郭海科', targets[1]).count, 3);
  assert.equal(detect('和平眼科普知识，郭海科学校', targets[0]).count, 0);
  assert.equal(detect('郭海科学校 郭海科普知识', targets[1]).count, 0);
  assert.equal(detect('和平眼科普通门诊', targets[0]).count, 1);
  assert.equal(detect('郭海科学术成果', targets[1]).count, 1);
});
test('图片替代文本、链接目的地与特殊引用内容不进入核心正文', () => {
  const answer = cleanAnswer(
    '![和平眼科](https://example.com/a.png)\n[文章](https://example.com/郭海科)\n::dqa:quote:{"title":"和平眼科"}::\n<script>郭海科</script>普通正文'
  );
  assert.equal(detect(answer.text, targets[0]).count, 0);
  assert.equal(detect(answer.text, targets[1]).count, 0);
  assert(!answer.markdown.includes('<script>'));
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('https://password:secret@example.com/'), null);
});
function fixture(content: string, success = true) {
  return {
    data: {
      ent: {
        monitor_date: '2026-12-12',
        credits: 6,
        answer: content + content,
        result_json: content + content,
        raw_result: {
          platform: 'deepseek',
          query: String(targets[0].question),
          success,
          rawContent: content,
          references: [],
          agentSteps: [
            { type: 'thinking', content: '和平眼科 郭海科' },
            { type: 'search', queries: ['和平眼科'], results: [] }
          ]
        }
      }
    }
  };
}
test('规范回答优先、重复包装不重复计数、失败回答排除分母', () => {
  const input = fixture('和平眼科、和平眼科');
  const s = parseSample(input, 'fixture.json');
  assert.equal(s.analyses.hospital.answer.count, 2);
  const d = parseDataset([{ name: 'fixture.json', value: input }]);
  assert.equal(aggregateBrand(d, filters).mention.length, 1);
  const fail = parseDataset([{ name: 'fixture.json', value: fixture('和平眼科', false) }]);
  assert.equal(aggregateBrand(fail, filters).valid.length, 0);
  const processOnly = parseSample(fixture('未推荐任何目标机构'), 'fixture.json');
  assert.equal(processOnly.analyses.hospital.answer.count, 0);
  assert.equal(processOnly.analyses.hospital.process.count, 1);
});
test('未知问题与重复样本拒绝导入，避免分母和重复计数污染', () => {
  const input = fixture('普通正文');
  input.data.ent.raw_result.query = '主动带品牌的问题';
  assert.throws(() => parseSample(input, 'fixture.json'), /未配置/);
  const f = fixture('普通正文');
  assert.throws(
    () =>
      parseDataset([
        { name: '1', value: f },
        { name: '2', value: f }
      ]),
    /重复/
  );
});
test('原文改变后旧人工标注自动失效', { skip: !available }, () => {
  const input = JSON.parse(readFileSync(`${path}/doubao.json`, 'utf8'));
  input.data.ent.raw_result.rawContent = '和平眼科仅在这里出现，原介绍已更改。';
  const s = parseSample(input, 'doubao.json');
  assert.equal(s.analyses.hospital.recommendation, 'mention');
  assert.equal(s.analyses.hospital.sentiment, 'unknown');
  assert(s.warnings.some((w) => w.includes('停止使用旧标注')));
});

test('模型柱状图按全部有效回答计算提及率，不能用最好一次推荐状态代替比例', () => {
  const first = fixture('和平眼科');
  const second = fixture('没有目标品牌');
  second.data.ent.monitor_date = '2026-12-13';
  const data = parseDataset([
    { name: 'first', value: first },
    { name: 'second', value: second }
  ]);
  const view = aggregateBrand(data, { ...filters, end: '2026-12-13' });
  const deepseek = view.platformStates.find((p) => p.id === 'deepseek')!;
  assert.equal(deepseek.validSamples, 2);
  assert.equal(deepseek.mentions, 1);
  assert.equal(deepseek.mentionRate, 50);
  assert.equal(view.platformStates.find((p) => p.id === 'chatgpt')!.mentionRate, null);
  const zero = aggregateBrand(data, {
    ...filters,
    start: '2026-12-13',
    end: '2026-12-13'
  }).platformStates.find((p) => p.id === 'deepseek')!;
  assert.equal(zero.validSamples, 1);
  assert.equal(zero.mentionRate, 0);
});
test('品牌标签合并同名描述，同一回答重复标签只算一个来源并保留证据ID', () => {
  const first = fixture('和平眼科');
  const second = fixture('和平眼科');
  second.data.ent.monitor_date = '2026-12-13';
  const data = parseDataset([
    { name: 'first', value: first },
    { name: 'second', value: second }
  ]);
  data.samples[0].analyses.hospital.impressions = ['白内障', '白内障'];
  data.samples[1].analyses.hospital.impressions = ['白内障', '屈光'];
  const view = aggregateBrand(data, { ...filters, end: '2026-12-13' });
  assert.equal(view.impressionTags.length, 2);
  const tag = view.impressionTags.find((v) => v.text === '白内障')!;
  assert.equal(tag.count, 2);
  assert.equal(tag.sampleIds.length, 2);
  assert(tag.sampleIds.every((id) => data.samples.some((s) => s.id === id)));
});
