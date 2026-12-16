import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { importGeo, readDataset } from '../src/lib/geo-import/store.ts';
import { geoImportSchema, type GeoImportRecord } from '../src/lib/geo-import/contract.ts';
import { sha256 } from '../src/lib/geo-import/normalize.ts';
import { aggregateBrand } from '../src/features/brand-influence/api/aggregate.ts';
import { parseDataset } from '../src/lib/brand-influence/parse.ts';
const document = fs.readFileSync('docs/geo-data-import-contract.md', 'utf8');
const example = JSON.parse(document.match(/```json\n([\s\S]*?)\n```/)![1]) as GeoImportRecord;
const filters = {
  target: 'hospital' as const,
  start: '2026-12-17',
  end: '2026-12-17',
  platform: 'all'
};
function context() {
  const root = fs.mkdtempSync(join(tmpdir(), 'geo-import-test-'));
  const source = join(root, 'source');
  fs.mkdirSync(source);
  const data = join(root, 'data');
  function input(r = structuredClone(example), name = 'result.json') {
    fs.writeFileSync(join(source, r.raw.filePath), r.answerMarkdown);
    fs.writeFileSync(join(source, name), JSON.stringify(r));
    return join(source, name);
  }
  const file = input();
  const options = { inputs: [file], dataDir: data, sourceRoot: source, apply: true };
  return {
    root,
    source,
    data,
    file,
    input,
    options,
    clean: () => fs.rmSync(root, { recursive: true, force: true })
  };
}
function prior(data: string) {
  fs.mkdirSync(join(data, 'raw'), { recursive: true });
  const raw = {
    data: {
      ent: {
        credits: 6,
        raw_result: {
          platform: 'deepseek',
          monitorDate: '2026-12-12',
          query: '上海有哪些比较好的眼科医院？',
          success: true,
          rawContent: '普通历史回答',
          references: []
        }
      }
    }
  };
  fs.writeFileSync(join(data, 'raw/legacy.json'), JSON.stringify(raw));
  const baseline = parseDataset([{ name: 'legacy.json', value: raw }]);
  fs.writeFileSync(join(data, 'normalized.json'), JSON.stringify(baseline));
  return baseline;
}
test('文档完整示例符合可执行合同、预检不创建数据目录', () => {
  const c = context();
  try {
    assert(geoImportSchema.safeParse(example).success);
    const r = importGeo({ ...c.options, apply: false });
    assert.equal(r.written, false);
    assert.equal(r.addedSamples, 2);
    assert.equal(fs.existsSync(c.data), false);
  } finally {
    c.clean();
  }
});
test('正式导入保留历史样本、六平台与原始证据、Tabbit双目标统计分别正确', () => {
  const c = context();
  try {
    const old = prior(c.data);
    const raw = fs.readFileSync(join(c.data, 'raw/legacy.json'));
    const result = importGeo(c.options);
    const data = readDataset(c.data);
    assert.equal(result.addedSamples, 2);
    assert.equal(data.samples.length, 3);
    assert.deepEqual(data.samples[0], old.samples[0]);
    assert.deepEqual(data.platforms.slice(0, 6), old.platforms);
    assert(fs.readFileSync(join(c.data, 'raw/legacy.json')).equals(raw));
    assert(data.platforms[6].name.includes('Tabbit'));
    assert.notEqual(data.samples[1].platform, 'deepseek');
    assert.equal(data.samples[1].geo?.family, 'deepseek');
    assert.equal(data.samples[1].geo?.collectionStatus, 'complete');
    const hospital = aggregateBrand(data, filters);
    const professor = aggregateBrand(data, { ...filters, target: 'professor' });
    assert.equal(hospital.valid.length, 1);
    assert.equal(professor.valid.length, 1);
    assert.equal(hospital.mentionRate, 100);
    assert.equal(professor.mentionRate, 100);
    assert.equal(hospital.soloRate, 0);
    assert.equal(hospital.positiveRate, 0);
    assert.equal(hospital.impressions.length, 1);
    assert.equal(hospital.sources.length, 1);
    assert.equal(hospital.peers.find((p) => p.name === '示例同行眼科医院')?.mentions, 1);
    const entry = data.importLedger!.entries[0];
    const bytes = fs.readFileSync(
      join(c.data, entry.archive, 'answers', `${example.raw.sha256}.md`)
    );
    assert.equal(sha256(bytes), example.raw.sha256);
    assert.equal(fs.statSync(join(c.data, 'normalized.json')).mode & 0o777, 0o600);
  } finally {
    c.clean();
  }
});
test('重复任务、重复文件与不同文件名不重复写入或统计', () => {
  const c = context();
  try {
    importGeo(c.options);
    const old = fs.readFileSync(join(c.data, 'normalized.json'));
    const repeat = importGeo(c.options);
    assert.equal(repeat.importedRecords, 0);
    assert.equal(repeat.skippedRecords, 1);
    assert.equal(repeat.written, false);
    assert(fs.readFileSync(join(c.data, 'normalized.json')).equals(old));
    const other = c.input(structuredClone(example), 'copy.json');
    const r = importGeo({ ...c.options, inputs: [c.file, other] });
    assert.equal(r.skippedRecords, 2);
    assert.equal(r.addedSamples, 0);
  } finally {
    c.clean();
  }
});
test('跨任务同日相同回答去重并记住别名任务，变更已有任务拒绝覆盖', () => {
  const c = context();
  try {
    importGeo(c.options);
    const alias = structuredClone(example);
    alias.taskId = 'alias-task';
    const file = c.input(alias, 'alias.json');
    const r = importGeo({ ...c.options, inputs: [file] });
    assert.equal(r.skippedRecords, 1);
    assert.equal(r.addedSamples, 0);
    alias.analysis.targets.hospital.reason = '修改分析';
    c.input(alias, 'alias.json');
    assert.throws(() => importGeo({ ...c.options, inputs: [file] }), /禁止覆盖/);
    assert.equal(readDataset(c.data).samples.length, 2);
  } finally {
    c.clean();
  }
});
test('同批多个模型同一taskId独立导入，不冒充原生平台', () => {
  const c = context();
  try {
    const second = structuredClone(example);
    second.model = { id: 'Hy4', provider: '腾讯混元' };
    const other = c.input(second, 'hy4.json');
    const r = importGeo({ ...c.options, inputs: [c.file, other] });
    assert.equal(r.importedRecords, 2);
    assert.equal(r.addedSamples, 4);
    const d = readDataset(c.data);
    assert.equal(new Set(d.samples.map((s) => s.id)).size, 4);
    assert.equal(d.platforms.filter((p) => p.id.startsWith('tabbit-')).length, 2);
    assert(
      d.samples
        .filter((sample) => sample.geo?.model === 'Hy4')
        .every((sample) => sample.geo?.family === 'hunyuan' && sample.geo.channel === 'tabbit')
    );
  } finally {
    c.clean();
  }
});
test('同批格式错误、无效日期、无时区、未知版本、虚构证据整批拒绝且无写入', () => {
  const c = context();
  try {
    const variants = [
      { ...structuredClone(example), monitorDate: '2026-02-30' },
      { ...structuredClone(example), monitoredAt: '2026-12-17T09:00:00' },
      { ...structuredClone(example), formatVersion: 'future/2' }
    ];
    const badEvidence = structuredClone(example);
    badEvidence.analysis.targets.hospital.sentimentEvidence = '回答未包含这段话';
    variants.push(badEvidence);
    for (const value of variants) {
      const bad = join(c.source, 'bad.json');
      fs.writeFileSync(bad, JSON.stringify(value));
      assert.throws(() => importGeo({ ...c.options, inputs: [c.file, bad] }));
      assert.equal(fs.existsSync(c.data), false);
    }
  } finally {
    c.clean();
  }
});
test('信源缺失仍保留完整正文有效样本，未知耗时和费用为null', () => {
  const c = context();
  try {
    const r = structuredClone(example);
    r.sources = {
      inlineStatus: 'not_collected',
      searchStatus: 'not_collected',
      inlineCitations: [],
      searchReferences: [],
      errors: ['采集未取得信源']
    };
    r.collection.durationSeconds = null;
    c.input(r);
    importGeo(c.options);
    const d = readDataset(c.data);
    assert.equal(aggregateBrand(d, filters).valid.length, 1);
    assert.equal(d.samples[0].sources.length, 0);
    assert.equal(d.samples[0].geo?.inlineSourceStatus, 'not_collected');
    assert.equal(d.samples[0].elapsedMs, null);
    assert.equal(d.samples[0].credits, null);
  } finally {
    c.clean();
  }
});
test('直接品牌评价保留历史记录，但不进入自然核心指标、趋势与模型表现', () => {
  const c = context();
  try {
    const r = structuredClone(example);
    r.question.category = 'direct_evaluation';
    r.question.text = '请评价和平眼科及郭海科';
    c.input(r);
    importGeo(c.options);
    const s = aggregateBrand(readDataset(c.data), filters);
    assert.equal(s.records.length, 1);
    assert.equal(s.valid.length, 0);
    assert.equal(s.mentionRate, null);
    assert.equal(s.totalVoice, 0);
    assert.equal(s.trend.length, 0);
    assert.equal(s.platformStates.find((v) => v.id.startsWith('tabbit-'))?.status, 'non_core');
    r.question.category = 'natural_combined';
    c.input(r);
    assert.throws(() => importGeo(c.options), /不能归入自然/);
  } finally {
    c.clean();
  }
});
test('未完成语义分析不作为有效统计样本，不删除之前正常数据', () => {
  const c = context();
  try {
    const old = prior(c.data);
    const r = structuredClone(example);
    r.analysis.status = 'partial';
    r.analysis.errors = ['分析中断'];
    c.input(r);
    importGeo(c.options);
    const d = readDataset(c.data);
    assert.deepEqual(d.samples[0], old.samples[0]);
    assert.equal(aggregateBrand(d, filters).valid.length, 0);
    assert.equal(d.samples.length, 3);
  } finally {
    c.clean();
  }
});
test('纯编号引用与无URL搜索候选保持未映射，信源标题不污染正文分子', () => {
  const c = context();
  try {
    const r = structuredClone(example);
    r.sources.inlineCitations = [
      {
        index: 1,
        title: null,
        url: null,
        citationMarker: null,
        snippet: null,
        publisher: null,
        cited: null
      }
    ];
    r.sources.inlineStatus = 'partial';
    r.sources.errors = ['仅有编号未映射'];
    r.sources.searchStatus = 'partial';
    r.sources.searchReferences = [
      {
        index: 1,
        title: '和平眼科的资料',
        url: null,
        citationMarker: null,
        snippet: null,
        publisher: null,
        cited: null
      }
    ];
    c.input(r);
    importGeo(c.options);
    const s = readDataset(c.data).samples[0];
    assert(s.sources.every((v) => v.url === null));
    assert(s.sources.every((v) => v.cited === null));
    assert.equal(s.analyses.hospital.answer.count, 1);
    assert.equal(s.analyses.hospital.sources.count, 1);
  } finally {
    c.clean();
  }
});
test('哈希不符、目录越界及符号链接拒绝，预检不改动既有文件', () => {
  const c = context();
  try {
    prior(c.data);
    const old = fs.readFileSync(join(c.data, 'normalized.json'));
    const r = structuredClone(example);
    r.raw.sha256 = '0'.repeat(64);
    c.input(r);
    assert.throws(() => importGeo(c.options), /SHA256/);
    r.raw.sha256 = example.raw.sha256;
    r.raw.filePath = '../outside.md';
    fs.writeFileSync(c.file, JSON.stringify(r));
    assert.throws(() => importGeo(c.options), /source-root/);
    fs.symlinkSync(join(c.source, 'answer.md'), join(c.source, 'link.md'));
    r.raw.filePath = 'link.md';
    fs.writeFileSync(c.file, JSON.stringify(r));
    assert.throws(() => importGeo(c.options), /符号链接/);
    assert(fs.readFileSync(join(c.data, 'normalized.json')).equals(old));
  } finally {
    c.clean();
  }
});
test('发布点模拟I/O失败回滚整批归档，旧normalized及写锁恢复', () => {
  const c = context();
  const original = fs.renameSync;
  try {
    prior(c.data);
    const old = fs.readFileSync(join(c.data, 'normalized.json'));
    fs.renameSync = ((from, to) => {
      if (String(to) === join(c.data, 'normalized.json')) throw new Error('模拟发布I/O失败');
      return original(from, to);
    }) as typeof fs.renameSync;
    syncBuiltinESMExports();
    assert.throws(() => importGeo(c.options), /模拟发布/);
    assert(fs.readFileSync(join(c.data, 'normalized.json')).equals(old));
    assert.equal(fs.existsSync(join(c.data, '.geo-import.lock')), false);
    assert.deepEqual(fs.readdirSync(join(c.data, 'imports')), []);
  } finally {
    fs.renameSync = original;
    syncBuiltinESMExports();
    c.clean();
  }
});
test('并发写锁阻止导入，禁止盲目清理其他写入者的锁', () => {
  const c = context();
  try {
    fs.mkdirSync(c.data);
    fs.writeFileSync(join(c.data, '.geo-import.lock'), 'occupied');
    assert.throws(() => importGeo(c.options), /写锁/);
    assert.equal(fs.readFileSync(join(c.data, '.geo-import.lock'), 'utf8'), 'occupied');
  } finally {
    c.clean();
  }
});
test('CLI输出可解析JSON且旧brand:import重建不会删除Hermes数据或台账', () => {
  const c = context();
  try {
    const run = spawnSync(
      process.execPath,
      [
        '--experimental-strip-types',
        'scripts/import-geo-data.mjs',
        '--input',
        c.file,
        '--data-dir',
        c.data,
        '--source-root',
        c.source,
        '--apply'
      ],
      { encoding: 'utf8' }
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.equal(JSON.parse(run.stdout).addedSamples, 2);
    prior(c.data); // Restore a legacy base, then exercise combined rebuilding from raw.
    importGeo(c.options);
    const before = readDataset(c.data);
    const imported = before.samples.filter((s) => s.geo);
    const legacy = spawnSync(
      process.execPath,
      ['--experimental-strip-types', 'scripts/import-brand-samples.mjs'],
      { encoding: 'utf8', env: { ...process.env, BRAND_DATA_DIR: c.data } }
    );
    assert.equal(legacy.status, 0, legacy.stderr);
    const after = readDataset(c.data);
    assert.deepEqual(
      after.samples.filter((s) => s.geo),
      imported
    );
    assert.deepEqual(after.importLedger, before.importLedger);
    assert.equal(after.samples.length, 3);
    const bad = spawnSync(process.execPath, ['scripts/import-geo-data.mjs', '--data-dir', c.data], {
      encoding: 'utf8'
    });
    assert.equal(bad.status, 1);
    assert.equal(JSON.parse(bad.stdout).ok, false);
  } finally {
    c.clean();
  }
});
test(
  '历史真实六平台副本兼容：新归档不改变任何原样本或历史统计',
  { skip: !fs.existsSync('data/brand-influence/normalized.json') },
  () => {
    const c = context();
    try {
      const old = JSON.parse(fs.readFileSync('data/brand-influence/normalized.json', 'utf8'));
      fs.mkdirSync(c.data);
      fs.writeFileSync(join(c.data, 'normalized.json'), JSON.stringify(old));
      importGeo(c.options);
      const next = readDataset(c.data);
      assert.deepEqual(next.samples.slice(0, old.samples.length), old.samples);
      for (const target of ['hospital', 'professor'] as const) {
        const f = { ...filters, target, start: '2026-12-12', end: '2026-12-12' };
        const { platformStates: currentPlatforms, ...actual } = aggregateBrand(next, f);
        const { platformStates: oldPlatforms, ...expected } = aggregateBrand(old, f);
        assert.deepEqual(actual, expected);
        assert.deepEqual(currentPlatforms.slice(0, oldPlatforms.length), oldPlatforms);
        assert(currentPlatforms.slice(oldPlatforms.length).every((v) => v.status === 'untested'));
      }
    } finally {
      c.clean();
    }
  }
);

test('跨日真实重复监测不被去重', () => {
  const c = context();
  try {
    importGeo(c.options);
    const r = structuredClone(example);
    r.taskId = 'example-next-day';
    r.monitorDate = '2026-12-18';
    r.monitoredAt = '2026-12-18T09:00:00+08:00';
    const next = c.input(r, 'next.json');
    assert.equal(importGeo({ ...c.options, inputs: [next] }).importedRecords, 1);
    const d = readDataset(c.data);
    assert.equal(d.samples.length, 4);
    assert.equal(aggregateBrand(d, { ...filters, end: '2026-12-18' }).valid.length, 2);
  } finally {
    c.clean();
  }
});
test('无法确认归属不计核心，确认无关时保留实际出现次数而不计提及', () => {
  const c = context();
  try {
    const r = structuredClone(example);
    const a = r.analysis.targets.hospital;
    a.mentioned = null;
    a.mentionEvidence = null;
    a.sentiment = 'unknown';
    a.sentimentEvidence = null;
    a.impressions = [];
    a.recommendation = 'unknown';
    c.input(r);
    importGeo(c.options);
    assert.equal(aggregateBrand(readDataset(c.data), filters).valid.length, 0);
    const other = context();
    try {
      a.mentioned = false;
      a.sentiment = 'none';
      a.recommendation = 'none';
      other.input(r);
      importGeo(other.options);
      const view = aggregateBrand(readDataset(other.data), filters);
      assert.equal(view.valid.length, 1);
      assert.equal(view.mention.length, 0);
      assert.equal(view.records[0].geo?.detectedAnswerOccurrences.hospital, 1);
    } finally {
      other.clean();
    }
  } finally {
    c.clean();
  }
});
