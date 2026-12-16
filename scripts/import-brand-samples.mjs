import { readFileSync, readdirSync, mkdirSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseDataset } from '../src/lib/brand-influence/parse.ts';
import { readDataset, withDataLock } from '../src/lib/geo-import/store.ts';
import { canonical, sha256 } from '../src/lib/geo-import/normalize.ts';
const root = resolve(process.env.BRAND_DATA_DIR || 'data/brand-influence');
const result = withDataLock(root, () => {
  const raw = join(root, 'raw');
  const inputs = readdirSync(raw).filter((f) => f.endsWith('.json')).toSorted().map((name) => ({ name, value: JSON.parse(readFileSync(join(raw, name), 'utf8')) }));
  if (!inputs.length) throw new Error('没有本地样本，禁止生成虚构数据');
  const current = readDataset(root);
  const legacy = parseDataset(inputs);
  const imported = current.samples.filter((s) => s.geo);
  const platforms = new Map([...current.platforms, ...legacy.platforms].map((p) => [p.id, p]));
  const data = { ...current, ...legacy, samples: [...legacy.samples, ...imported], platforms: [...platforms.values()], limitations: [...new Set([...legacy.limitations, ...current.limitations])] };
  data.fingerprint = sha256(canonical({ legacy: legacy.fingerprint, imported, ledger: current.importLedger ?? null }));
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const temporary = join(root, `.normalized-${randomUUID()}.tmp`);
  try { writeFileSync(temporary, JSON.stringify(data), { mode: 0o600, flag: 'wx' }); renameSync(temporary, join(root, 'normalized.json')); }
  finally { rmSync(temporary, { force: true }); }
  return { samples: data.samples.length, valid: data.samples.filter((s) => s.valid).length, sources: data.samples.reduce((n, s) => n + s.sources.length, 0), credits: data.samples.reduce((n, s) => n + (s.credits ?? 0), 0), fingerprint: data.fingerprint };
});
console.log(JSON.stringify(result));
