// Read-only comparison of private fixtures. Writes aggregate counts only.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { homedir } from 'node:os';
import Database from 'better-sqlite3';
import { openReputation, readDataset } from '../src/lib/reputation/store.ts';
import { reputationView, trackingPlan } from '../src/lib/reputation/aggregate.ts';
const sourceRoot = process.env.REPUTATION_SOURCE_PROJECT;
if (!sourceRoot) throw new Error('REPUTATION_SOURCE_PROJECT is required');
const db = openReputation();
const documents = () => db.prepare('SELECT kind,id,value FROM reputation_documents ORDER BY kind,id').all();
const before = JSON.stringify(documents());
const schemaBefore = JSON.stringify(db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all());
const inputs = [
  ['xiaohongshu', join(homedir(), 'Desktop/小红书和平眼科采集/【社媒助手】笔记数据-20261213-1017.xlsx'), join(homedir(), 'Desktop/小红书和平眼科采集/【社媒助手】评论数据-20261213-1114.xlsx'), 'data/reputation/annotations.json'],
  ['douyin', join(homedir(), 'Desktop/抖音数据采集/【社媒助手】视频数据-20261213-1632.xlsx'), join(homedir(), 'Desktop/抖音数据采集/【社媒助手】评论数据-20261213-1646.xlsx'), 'data/reputation/douyin-annotations.json']
];
const imports = [];
for (const [platform, works, comments, annotations] of inputs) {
  const report = JSON.parse(execFileSync(process.execPath, ['scripts/import-reputation.mjs', '--platform', platform, works, comments, annotations], { encoding:'utf8' }));
  assert.equal(report.skippedDuplicateBatch, true);
  imports.push({ platform, ...report, files: [works,comments].map(path => ({ file: path.split('/').at(-1), sha256: createHash('sha256').update(readFileSync(path)).digest('hex') })) });
}
assert.equal(JSON.stringify(documents()), before);
assert.equal(JSON.stringify(db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all()), schemaBefore);
const data = readDataset(db);
const source = new Database(join(sourceRoot,'data/reputation.sqlite'), { readonly:true });
const original = source.prepare("SELECT kind,id,value FROM reputation_documents WHERE kind IN ('posts','comments','assessments','snapshots','tracking') ORDER BY kind,id").all();
const current = new Map(documents().map(row => [row.kind + ':' + row.id, row.value]));
for (const row of original) assert.equal(current.get(row.kind + ':' + row.id), row.value);
source.close();
assert.equal(data.posts.length,40); assert.equal(data.comments.length,184); assert.equal(data.snapshots.length,52); assert.equal(data.assessments.length,448);
for (const kind of ['posts','comments']) assert.equal(new Set(data[kind].map(r=>r.id)).size, data[kind].length);
assert.ok(data.posts.filter(p=>p.platform==='douyin').every(p=>typeof p.id==='string' && /^\d{19}$/.test(p.id)));
const statistics=[]; const exclusions=[];
for (const platform of ['xiaohongshu','douyin','wechat','channels']) for (const brand of ['hospital','professor']) {
  const v = reputationView(data,brand,platform,0,data.asOf);
  statistics.push({ platform,brand, works:v.postStats, comments:v.commentStats, positiveTop30:v.ranked('positive',false).length,negativeTop30:v.ranked('negative',false).length, alerts:v.alerts.length, pendingFeedback:v.visible.filter(a=>a.status!=='已处理' && ((a.sentiment==='pending' && (!a.excluded || a.exclusionCode==='unknown-target')) || (!a.excluded && a.sentiment==='negative' && a.status==='待核实'))).length });
  for (const kind of ['post','comment']) {
    const reasons={};
    for (const a of v.visible.filter(a=>a.kind===kind)) {
      const p=kind==='post'?v.posts.get(a.id):null;
      const excluded=a.excluded || !['positive','neutral','negative'].includes(a.sentiment) || (p && (p.account!=='external'||(p.promotion&&p.promotion!=='none')));
      if (excluded) { const key=a.exclusionCode || (p?.account==='official'?'official-work':p?.account==='pending'?'account-unconfirmed':a.sentiment==='irrelevant'?'legacy-irrelevant':'legacy-excluded'); reasons[key]=(reasons[key]||0)+1; }
    }
    const legacyReasons = {};
    if (platform === 'xiaohongshu') for (const a of v.visible.filter(a=>a.kind===kind && (a.excluded || !['positive','neutral','negative'].includes(a.sentiment)))) legacyReasons[a.reason]=(legacyReasons[a.reason]||0)+1;
    exclusions.push({platform,brand,kind,reasons,legacyReasons,total:Object.values(reasons).reduce((a,b)=>a+b,0)});
  }
}
const xhs=statistics.find(v=>v.platform==='xiaohongshu'&&v.brand==='hospital');
assert.deepEqual(xhs.works,{total:3,positive:2,neutral:1,negative:0});
assert.deepEqual(xhs.comments,{total:20,positive:4,neutral:15,negative:1});
const plans=data.posts.map(p=>trackingPlan(data,p.id));
const output=resolve('../work/phase4-acceptance');mkdirSync(output,{recursive:true});
writeFileSync(join(output,'import-and-statistics.json'),JSON.stringify({ imports, totals:{works:data.posts.length,comments:data.comments.length,snapshots:data.snapshots.length,assessments:data.assessments.length,tracking:data.tracking.length}, statistics, exclusions, originalXhsRecordsUnchanged:original.length, duplicateImportDocumentsUnchanged:true, schemaUnchanged:true, plans:{continuous:plans.filter(p=>p.continuous).length,needsDetailLookup:plans.filter(p=>p.needsDetailLookup).length}, notes:['Two confirmed XHS official accounts retained.','Four Douyin possible promotion accounts remain unconfirmed by user; excluded pending verification.','No confirmed Douyin official UID; suspected official replies excluded.','Only local text/context annotations, no AI classification or external requests.','One same-day batch splits across two minutes; Douyin27 + XHS25 snapshots.','Business raw texts and account IDs intentionally omitted.'] },null,2));
db.close();
console.log(JSON.stringify({statistics,originalXhsRecordsUnchanged:original.length,duplicateImports:true,schemaUnchanged:true}));
