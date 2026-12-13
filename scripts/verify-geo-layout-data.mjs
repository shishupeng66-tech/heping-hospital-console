// Compare layout-only branch with the approved phase-1 aggregation on one snapshot.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { aggregateBrand } from '../src/features/brand-influence/api/aggregate.ts';

const baseline = 'b17c074';
const path = 'src/features/brand-influence/api/aggregate.ts';
const beforeSource = execFileSync('git', ['show', `${baseline}:${path}`], { encoding: 'utf8' });
const baselineModule = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(beforeSource)).toString('base64')}`);
const source = readFileSync('data/brand-influence/normalized.json');
const data = JSON.parse(source);
const rows = [];
for (const target of ['hospital', 'professor']) {
  for (const platform of ['all', ...data.platforms.map((p) => p.id)]) {
    for (const [start, end] of [['2026-12-12', '2026-12-12'], ['2026-12-01', '2026-12-11'], ['2026-12-01', '2026-12-31'], ['2026-12-13', '2026-12-12']]) {
      const filters = { target, platform, start, end };
      const before = baselineModule.aggregateBrand(data, filters);
      const after = aggregateBrand(data, filters);
      assert.deepEqual(after, before);
      rows.push({ ...filters, valid: after.valid.length, mentionRate: after.mentionRate,
        soloRate: after.soloRate, positiveRate: after.positiveRate, ownRank: after.own.rank,
        ownShare: after.own.share, totalVoice: after.totalVoice, sources: after.sources.length, equal: true });
    }
  }
}
const protectedPaths = [path, 'src/features/brand-influence/api/types.ts', 'src/lib/brand-influence/config.ts', 'src/lib/brand-influence/parse.ts', 'src/lib/brand-influence/annotations.ts'];
for (const file of protectedPaths) assert.equal(readFileSync(file, 'utf8'), execFileSync('git', ['show', `${baseline}:${file}`], { encoding: 'utf8' }));
const output = process.env.GEO_ACCEPTANCE_DIR || '../work/phase3-geo-v2';
mkdirSync(output, { recursive: true });
writeFileSync(`${output}/statistics-consistency.json`, JSON.stringify({ baseline,
  snapshotSha256: createHash('sha256').update(source).digest('hex'), sampleCount: data.samples.length,
  comparedFullAggregateObjects: rows.length, protectedPaths, rows }, null, 2));
console.log(`${rows.length} complete aggregate comparisons passed; all protected rules unchanged.`);
