import {
  readFileSync,
  readdirSync,
  lstatSync,
  realpathSync,
  existsSync,
  mkdirSync,
  openSync,
  closeSync,
  writeFileSync,
  fsyncSync,
  renameSync,
  rmSync
} from 'node:fs';
import { resolve, join, relative, isAbsolute, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { BrandDataset } from '../../features/brand-influence/api/types.ts';
import { parseDataset } from '../brand-influence/parse.ts';
import { geoImportSchema, type GeoImportRecord } from './contract.ts';
import {
  canonical,
  contentKey,
  normalizeRecord,
  platformId,
  recordHash,
  recordKey,
  sha256
} from './normalize.ts';
export class ImportError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
interface LedgerEntry {
  key: string;
  recordHash: string;
  contentKey: string;
  inputHash: string;
  sampleIds: string[];
  archive: string;
}
export interface ImportDataset extends BrandDataset {
  importLedger?: { version: 1; entries: LedgerEntry[] };
}
export interface ImportOptions {
  inputs: string[];
  dataDir: string;
  sourceRoot: string;
  apply: boolean;
}
function fail(code: string, message: string): never {
  throw new ImportError(code, message);
}
function regularFile(path: string): Buffer {
  const info = lstatSync(path);
  if (!info.isFile() || info.isSymbolicLink()) fail('UNSAFE_FILE', '只允许普通文件');
  if (info.size > 16 * 1024 * 1024) fail('INPUT_TOO_LARGE', '单文件超过16MiB限制');
  return readFileSync(path);
}
function rawFile(root: string, path: string): Buffer {
  const candidate = resolve(root, path);
  const rel = relative(root, candidate);
  if (!rel || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel))
    fail('RAW_PATH_ESCAPE', '原文路径超出source-root');
  if (lstatSync(root).isSymbolicLink()) fail('UNSAFE_FILE', 'source-root不能是符号链接');
  let current = root;
  for (const part of rel.split(sep)) {
    current = join(current, part);
    if (lstatSync(current).isSymbolicLink()) fail('UNSAFE_FILE', '原文路径不能经过符号链接');
  }
  const physical = relative(realpathSync(root), realpathSync(candidate));
  if (physical === '..' || physical.startsWith(`..${sep}`) || isAbsolute(physical))
    fail('RAW_PATH_ESCAPE', '原文真实路径越界');
  return regularFile(candidate);
}
export function readDataset(root: string): ImportDataset {
  const normalized = join(root, 'normalized.json');
  if (existsSync(normalized)) {
    const value = JSON.parse(regularFile(normalized).toString('utf8')) as ImportDataset;
    if (
      value.version !== 1 ||
      !Array.isArray(value.samples) ||
      !Array.isArray(value.platforms) ||
      !Array.isArray(value.targets) ||
      !Array.isArray(value.limitations)
    )
      fail('INVALID_DATASET', '既有标准化文件不兼容，拒绝覆盖');
    if (new Set(value.samples.map((s) => s.id)).size !== value.samples.length)
      fail('INVALID_DATASET', '既有样本ID重复');
    if (
      value.importLedger &&
      (value.importLedger.version !== 1 || !Array.isArray(value.importLedger.entries))
    )
      fail('INVALID_LEDGER', '导入台账版本不兼容');
    return value;
  }
  const raw = join(root, 'raw');
  const inputs = existsSync(raw)
    ? readdirSync(raw)
        .filter((f) => f.endsWith('.json'))
        .toSorted()
        .map((name) => ({
          name,
          value: JSON.parse(regularFile(join(raw, name)).toString('utf8')) as unknown
        }))
    : [];
  return parseDataset(inputs);
}
export function withDataLock<T>(root: string, operation: () => T): T {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (lstatSync(root).isSymbolicLink()) fail('UNSAFE_DIRECTORY', '数据目录不能为符号链接');
  const lock = join(root, '.geo-import.lock');
  let fd: number;
  try {
    fd = openSync(lock, 'wx', 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      fail('DATA_LOCKED', '数据目录存在写锁；先确认原导入进程已结束，禁止盲目删锁或并发重试');
    throw error;
  }
  try {
    writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
    fsyncSync(fd);
    return operation();
  } finally {
    closeSync(fd);
    rmSync(lock);
  }
}
function durableJson(path: string, value: unknown): void {
  const fd = openSync(path, 'wx', 0o600);
  try {
    writeFileSync(fd, JSON.stringify(value));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
function syncDirectory(path: string): void {
  const fd = openSync(path, 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
interface Prepared {
  record: GeoImportRecord;
  input: Buffer;
  answer: Buffer;
  inputHash: string;
  key: string;
  hash: string;
  contentKey: string;
}
function prepare(options: ImportOptions): Prepared[] {
  if (!options.inputs.length) fail('NO_INPUT', '至少指定一个--input');
  const result: Prepared[] = [];
  for (const input of options.inputs) {
    const bytes = regularFile(resolve(input));
    let value: unknown;
    try {
      value = JSON.parse(bytes.toString('utf8'));
    } catch {
      fail('INVALID_JSON', '输入不是有效JSON');
    }
    const records: unknown[] = Array.isArray(value) ? value : [value];
    if (!records.length) fail('EMPTY_BATCH', '禁止空批次');
    if (result.length + records.length > 100) fail('BATCH_TOO_LARGE', '单批最多100个模型回答');
    for (let index = 0; index < records.length; index++) {
      const parsed = geoImportSchema.safeParse(records[index]);
      if (!parsed.success)
        fail(
          'INVALID_RECORD',
          `记录${index + 1}：${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`
        );
      const record = parsed.data;
      const answer = rawFile(resolve(options.sourceRoot), record.raw.filePath);
      if (
        sha256(answer) !== record.raw.sha256 ||
        !Buffer.from(record.answerMarkdown, 'utf8').equals(answer)
      )
        fail('RAW_HASH_MISMATCH', '原始文件、正文与SHA256不一致');
      result.push({
        record,
        input: bytes,
        answer,
        inputHash: sha256(bytes),
        key: recordKey(record),
        hash: recordHash(record),
        contentKey: contentKey(record)
      });
    }
  }
  return result;
}
export function importGeo(options: ImportOptions) {
  const root = resolve(options.dataDir);
  // Complete all untrusted format/evidence/path validation before any writes.
  const prepared = prepare(options);
  const execute = () => {
    const previous = readDataset(root);
    const entries = [...(previous.importLedger?.entries ?? [])];
    const keys = new Map(entries.map((e) => [e.key, e.recordHash]));
    const contents = new Set(entries.map((e) => e.contentKey));
    const pending: Prepared[] = [];
    const newRecords: Prepared[] = [];
    let skipped = 0;
    for (const item of prepared) {
      if (keys.has(item.key)) {
        if (keys.get(item.key) !== item.hash)
          fail(
            'TASK_CONFLICT',
            '同一任务及模型内容发生变化，禁止覆盖既有分析；需采用新的获批任务ID'
          );
        skipped++;
        continue;
      }
      keys.set(item.key, item.hash);
      if (contents.has(item.contentKey)) {
        skipped++;
        newRecords.push(item);
        continue;
      }
      contents.add(item.contentKey);
      pending.push(item);
      newRecords.push(item);
    }
    const added = pending.flatMap((p) => normalizeRecord(p.record));
    const existingIds = new Set(previous.samples.map((s) => s.id));
    if (added.some((s) => existingIds.has(s.id))) fail('SAMPLE_CONFLICT', '新样本ID与历史样本冲突');
    const warnings = pending.flatMap((p) => [
      ...(p.record.analysis.status !== 'complete' || p.record.collection.status !== 'complete'
        ? ['存在未完成回答/分析，仅归档不计核心样本']
        : []),
      ...(!['complete', 'not_provided'].includes(p.record.sources.inlineStatus) ||
      !['complete', 'not_provided'].includes(p.record.sources.searchStatus)
        ? ['存在未补齐信源，保留明确缺失状态']
        : [])
    ]);
    const summary = {
      ok: true,
      mode: options.apply ? 'apply' : 'dry-run',
      inputRecords: prepared.length,
      importedRecords: pending.length,
      skippedRecords: skipped,
      addedSamples: added.length,
      totalSamples: previous.samples.length + added.length,
      warnings: [...new Set(warnings)],
      written: false
    };
    if (!options.apply || !newRecords.length) return summary;
    const archive = `imports/${randomUUID()}`;
    const stage = join(root, `.geo-import-stage-${randomUUID()}`);
    const destination = join(root, archive);
    const temporary = join(root, `.normalized-${randomUUID()}.tmp`);
    let published = false;
    let archived = false;
    try {
      mkdirSync(stage, { mode: 0o700 });
      const originals = join(stage, 'inputs');
      const answers = join(stage, 'answers');
      mkdirSync(originals, { mode: 0o700 });
      mkdirSync(answers, { mode: 0o700 });
      const uniqueInputs = new Set<string>();
      const uniqueAnswers = new Set<string>();
      for (const item of newRecords) {
        if (!uniqueInputs.has(item.inputHash)) {
          writeFileSync(join(originals, `${item.inputHash}.json`), item.input, {
            mode: 0o600,
            flag: 'wx'
          });
          uniqueInputs.add(item.inputHash);
        }
        if (!uniqueAnswers.has(item.record.raw.sha256)) {
          writeFileSync(join(answers, `${item.record.raw.sha256}.md`), item.answer, {
            mode: 0o600,
            flag: 'wx'
          });
          uniqueAnswers.add(item.record.raw.sha256);
        }
        entries.push({
          key: item.key,
          recordHash: item.hash,
          contentKey: item.contentKey,
          inputHash: item.inputHash,
          sampleIds:
            entries.find((e) => e.contentKey === item.contentKey)?.sampleIds ??
            added
              .filter(
                (s) =>
                  s.geo?.taskId === item.record.taskId && s.platform === platformId(item.record)
              )
              .map((s) => s.id),
          archive
        });
      }
      // Retain a complete prior business snapshot before the single publication rename.
      durableJson(join(stage, 'normalized-before.json'), previous);
      durableJson(join(stage, 'manifest.json'), {
        version: 1,
        entries: entries.slice(-newRecords.length)
      });
      const platforms = new Map(previous.platforms.map((p) => [p.id, p]));
      for (const item of pending)
        platforms.set(platformId(item.record), {
          id: platformId(item.record),
          name: `Tabbit · ${item.record.model.provider} / ${item.record.model.id}`
        });
      const next: ImportDataset = {
        ...previous,
        importedAt: new Date().toISOString(),
        samples: [...previous.samples, ...added],
        platforms: [...platforms.values()],
        limitations: [
          ...new Set([
            ...previous.limitations,
            'Hermes新增批次与历史平台分别标识；既有说明中的初始批次数量保留为历史背景，当前指标以筛选后的实际样本计算。'
          ])
        ],
        importLedger: { version: 1, entries }
      };
      next.fingerprint = sha256(
        canonical({ samples: next.samples, platforms: next.platforms, entries })
      );
      durableJson(temporary, next);
      mkdirSync(join(root, 'imports'), { recursive: true, mode: 0o700 });
      renameSync(stage, destination);
      archived = true;
      // Preserve original input bytes on stable storage before exposing their normalized snapshot.
      for (const directory of [
        originals.replace(stage, destination),
        answers.replace(stage, destination)
      ]) {
        for (const filename of readdirSync(directory)) {
          const fd = openSync(join(directory, filename), 'r');
          try {
            fsyncSync(fd);
          } finally {
            closeSync(fd);
          }
        }
        syncDirectory(directory);
      }
      syncDirectory(destination);
      syncDirectory(join(root, 'imports'));
      renameSync(temporary, join(root, 'normalized.json'));
      published = true;
      // Errors after the publication point must not delete referenced evidence.
      try {
        syncDirectory(root);
      } catch {
        warnings.push('已发布快照，目录刷盘状态需人工确认');
      }
      return {
        ...summary,
        warnings: [...new Set(warnings)],
        written: true,
        archive,
        normalizedPath: join(root, 'normalized.json'),
        fingerprint: next.fingerprint
      };
    } catch (error) {
      if (!published && archived) rmSync(destination, { recursive: true, force: true });
      throw error;
    } finally {
      rmSync(stage, { recursive: true, force: true });
      rmSync(temporary, { force: true });
    }
  };
  return options.apply ? withDataLock(root, execute) : execute();
}
